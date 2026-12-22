import type { RemoteTrack, Room } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import { arrayBufferToBase64 } from '../lib/pcm';

export type AvatarStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

interface AvatarSession {
  sessionId: string;
  sessionToken: string;
  livekitUrl: string;
  livekitToken: string;
  wsUrl?: string;
}

const LIVEAVATAR_API = 'https://api.liveavatar.com/v1/sessions';
const KEEP_ALIVE_MS = 8_000;
const CONNECT_TIMEOUT_MS = 30_000;
const RESTART_DELAY_MS = 3_000;

/**
 * LiveAvatar + LiveKit WebRTC lifecycle with keep-alive, WebSocket reconnect
 * and silent auto-restart. Ported from v1 into an isolated, typed hook.
 */
export function useAvatarSession() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<AvatarStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const sessionRef = useRef<AvatarSession | null>(null);
  const roomRef = useRef<Room | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const keepAliveRef = useRef<number | null>(null);
  const scenarioRef = useRef<string | null>(null);
  const manualStopRef = useRef(false);
  const restartingRef = useRef(false);
  const audioElementsRef = useRef<HTMLMediaElement[]>([]);
  const connectTimeoutRef = useRef<number | null>(null);

  const stopRemoteSession = useCallback((session: AvatarSession | null) => {
    if (!session) return;
    fetch(`${LIVEAVATAR_API}/stop`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.sessionToken}` },
      body: JSON.stringify({ session_id: session.sessionId }),
      keepalive: true,
    }).catch(() => undefined);
  }, []);

  const teardown = useCallback(
    (stopRemote: boolean) => {
      if (keepAliveRef.current) window.clearInterval(keepAliveRef.current);
      if (connectTimeoutRef.current) window.clearTimeout(connectTimeoutRef.current);
      keepAliveRef.current = null;
      connectTimeoutRef.current = null;

      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
      if (roomRef.current) {
        roomRef.current.removeAllListeners();
        void roomRef.current.disconnect();
        roomRef.current = null;
      }
      audioElementsRef.current.forEach((el) => el.remove());
      audioElementsRef.current = [];
      if (videoRef.current) videoRef.current.srcObject = null;
      if (stopRemote) stopRemoteSession(sessionRef.current);
      sessionRef.current = null;
      setSpeaking(false);
    },
    [stopRemoteSession],
  );

  const connectWebSocket = useCallback(() => {
    const session = sessionRef.current;
    if (!session?.wsUrl) return;
    const ws = new WebSocket(session.wsUrl);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as { type?: string };
        if (message.type === 'agent.speaking_start' || message.type === 'avatar.speaking_start') setSpeaking(true);
        if (message.type === 'agent.speaking_end' || message.type === 'avatar.speaking_end') setSpeaking(false);
      } catch {
        /* non-JSON frame */
      }
    };
    ws.onclose = () => {
      if (!manualStopRef.current && sessionRef.current) {
        window.setTimeout(() => {
          if (!manualStopRef.current && sessionRef.current) connectWebSocket();
        }, 2_000);
      }
    };
  }, []);

  const restartRef = useRef<() => void>(() => undefined);
  const scheduleRestart = () => restartRef.current();

  const connect = useCallback(
    async (scenarioId: string) => {
      if (sessionRef.current || status === 'connecting') return;
      manualStopRef.current = false;
      scenarioRef.current = scenarioId;
      setError(null);
      setStatus(restartingRef.current ? 'reconnecting' : 'connecting');

      try {
        const { sessionToken, sessionId } = await api.avatarToken(scenarioId);
        const startResponse = await fetch(`${LIVEAVATAR_API}/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionToken}` },
          body: JSON.stringify({ session_token: sessionToken }),
        });
        if (!startResponse.ok) {
          let reason = `status ${startResponse.status}`;
          try {
            const body = (await startResponse.json()) as { message?: string };
            if (body.message) reason = body.message;
          } catch {
            /* non-JSON */
          }
          if (/credit/i.test(reason)) throw new Error('Video avatar unavailable: your LiveAvatar account has insufficient credits. Continuing in audio-only mode.');
          throw new Error(`Video avatar could not start (${reason}). Continuing in audio-only mode.`);
        }
        const started = (await startResponse.json()) as {
          data: { session_id: string; livekit_url: string; livekit_client_token: string; ws_url?: string };
        };

        sessionRef.current = {
          sessionId: started.data.session_id ?? sessionId,
          sessionToken,
          livekitUrl: started.data.livekit_url,
          livekitToken: started.data.livekit_client_token,
          wsUrl: started.data.ws_url,
        };

        const { Room, RoomEvent, Track, VideoPresets } = await import('livekit-client');
        const room = new Room({ adaptiveStream: true, dynacast: true, videoCaptureDefaults: { resolution: VideoPresets.h720.resolution } });
        roomRef.current = room;

        room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
          if (track.kind === Track.Kind.Video && videoRef.current) {
            track.attach(videoRef.current);
            videoRef.current.muted = false;
            void videoRef.current.play().catch(() => undefined);
            if (connectTimeoutRef.current) window.clearTimeout(connectTimeoutRef.current);
            restartingRef.current = false;
            setStatus('connected');
          } else if (track.kind === Track.Kind.Audio) {
            const element = track.attach();
            element.style.display = 'none';
            document.body.appendChild(element);
            audioElementsRef.current.push(element);
            void element.play().catch(() => undefined);
          }
        });
        room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          track.detach();
          if (track.kind === Track.Kind.Video && !manualStopRef.current) scheduleRestart();
        });
        room.on(RoomEvent.Reconnecting, () => setStatus('reconnecting'));
        room.on(RoomEvent.Reconnected, () => setStatus('connected'));
        room.on(RoomEvent.Disconnected, () => {
          if (!manualStopRef.current) scheduleRestart();
        });

        connectTimeoutRef.current = window.setTimeout(() => {
          if (sessionRef.current && !manualStopRef.current) {
            teardown(true);
            setError('The video avatar took too long to connect. Continuing in audio-only mode.');
            setStatus('error');
          }
        }, CONNECT_TIMEOUT_MS);

        await room.connect(sessionRef.current.livekitUrl, sessionRef.current.livekitToken);
        connectWebSocket();

        keepAliveRef.current = window.setInterval(() => {
          const session = sessionRef.current;
          if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: 'session.keep_alive' }));
          if (session) {
            fetch(`${LIVEAVATAR_API}/keep_alive`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.sessionToken}` },
              body: JSON.stringify({ session_id: session.sessionId }),
            }).catch(() => undefined);
          }
        }, KEEP_ALIVE_MS);
      } catch (err) {
        teardown(true);
        restartingRef.current = false;
        setError(err instanceof Error ? err.message : 'Could not connect the video avatar.');
        setStatus('error');
      }
    },
    [connectWebSocket, status, teardown],
  );

  restartRef.current = () => {
    if (restartingRef.current || manualStopRef.current) return;
    restartingRef.current = true;
    setStatus('reconnecting');
    teardown(true);
    window.setTimeout(() => {
      if (scenarioRef.current && !manualStopRef.current) void connect(scenarioRef.current);
      else restartingRef.current = false;
    }, RESTART_DELAY_MS);
  };

  const disconnect = useCallback(() => {
    manualStopRef.current = true;
    restartingRef.current = false;
    teardown(true);
    setStatus('idle');
  }, [teardown]);

  /** Streams PCM to the avatar for native lip-sync. Returns false if not ready. */
  const speakPcm = useCallback((pcm: ArrayBuffer): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: 'agent.speak', audio: arrayBufferToBase64(pcm) }));
    return true;
  }, []);

  const interrupt = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) wsRef.current.send(JSON.stringify({ type: 'agent.stop_speaking' }));
    setSpeaking(false);
  }, []);

  const isReady = useCallback(() => wsRef.current?.readyState === WebSocket.OPEN && status === 'connected', [status]);

  useEffect(() => {
    const onUnload = () => {
      manualStopRef.current = true;
      stopRemoteSession(sessionRef.current);
    };
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      manualStopRef.current = true;
      teardown(true);
    };
  }, [stopRemoteSession, teardown]);

  return { videoRef, status, error, speaking, connect, disconnect, speakPcm, interrupt, isReady };
}

export type AvatarController = ReturnType<typeof useAvatarSession>;
