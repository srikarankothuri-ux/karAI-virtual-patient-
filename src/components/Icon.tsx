interface IconProps {
  name: string;
  className?: string;
  filled?: boolean;
  title?: string;
}

/** Material Symbols (Sharp) glyph. Decorative unless a title is given. */
export function Icon({ name, className = '', filled = false, title }: IconProps) {
  return (
    <span
      className={`material-symbols-sharp icon ${filled ? 'icon-filled' : ''} ${className}`}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      role={title ? 'img' : undefined}
    >
      {name}
    </span>
  );
}
