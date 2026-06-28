"""
Convert presentation.html content into a PowerPoint (.pptx) file.
Rewritten in simple, natural human language.
Includes data flow diagram on the architecture slide.
"""

from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

# ---- Color palette (white-theme) ----
BLUE    = RGBColor(0x25, 0x63, 0xEB)
INDIGO  = RGBColor(0x4F, 0x46, 0xE5)
PURPLE  = RGBColor(0x7C, 0x3A, 0xED)
TEAL    = RGBColor(0x0D, 0x94, 0x88)
GREEN   = RGBColor(0x16, 0xA3, 0x4A)
ROSE    = RGBColor(0xE1, 0x1D, 0x48)
AMBER   = RGBColor(0xD9, 0x77, 0x06)
CYAN    = RGBColor(0x08, 0x91, 0xB2)

TEXT_1  = RGBColor(0x1A, 0x1A, 0x2E)
TEXT_2  = RGBColor(0x4A, 0x4A, 0x68)
TEXT_3  = RGBColor(0x88, 0x88, 0xA0)
WHITE   = RGBColor(0xFF, 0xFF, 0xFF)
SURFACE = RGBColor(0xF7, 0xF8, 0xFA)
LIGHT_BORDER = RGBColor(0xE0, 0xE0, 0xE8)

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)


# ---- Helper functions ----
def add_blank_slide():
    layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(layout)
    bg = slide.background
    fill = bg.fill
    fill.solid()
    fill.fore_color.rgb = WHITE
    return slide


def add_textbox(slide, left, top, width, height):
    return slide.shapes.add_textbox(left, top, width, height)


def set_text(tf, text, font_size=18, color=TEXT_1, bold=False, alignment=PP_ALIGN.LEFT, font_name="Calibri"):
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = text
    p.font.size = Pt(font_size)
    p.font.color.rgb = color
    p.font.bold = bold
    p.font.name = font_name
    p.alignment = alignment
    return p


def add_paragraph(tf, text, font_size=14, color=TEXT_2, bold=False, space_before=Pt(4), space_after=Pt(2), alignment=PP_ALIGN.LEFT, font_name="Calibri"):
    p = tf.add_paragraph()
    p.text = text
    p.font.size = Pt(font_size)
    p.font.color.rgb = color
    p.font.bold = bold
    p.font.name = font_name
    p.space_before = space_before
    p.space_after = space_after
    p.alignment = alignment
    return p


def add_badge(slide, text, color, top=Inches(0.6)):
    tb = add_textbox(slide, Inches(0.5), top, SLIDE_W - Inches(1), Inches(0.4))
    p = set_text(tb.text_frame, text.upper(), font_size=9, color=color, bold=True, alignment=PP_ALIGN.CENTER)


def add_title(slide, text, top=Inches(1.0), color=TEXT_1, font_size=32):
    tb = add_textbox(slide, Inches(0.5), top, SLIDE_W - Inches(1), Inches(0.8))
    set_text(tb.text_frame, text, font_size=font_size, color=color, bold=True, alignment=PP_ALIGN.CENTER)


def add_separator(slide, color, top=Inches(1.85)):
    shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(6.15), top, Inches(1), Pt(4))
    shape.fill.solid()
    shape.fill.fore_color.rgb = color
    shape.line.fill.background()


def add_subtitle(slide, text, top=Inches(2.1)):
    tb = add_textbox(slide, Inches(1.5), top, SLIDE_W - Inches(3), Inches(0.8))
    set_text(tb.text_frame, text, font_size=15, color=TEXT_2, alignment=PP_ALIGN.CENTER)


def add_card(slide, left, top, width, height, icon, title, body):
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, height)
    shape.fill.solid()
    shape.fill.fore_color.rgb = SURFACE
    shape.line.color.rgb = LIGHT_BORDER
    shape.line.width = Pt(0.75)
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = Pt(14)
    tf.margin_right = Pt(14)
    tf.margin_top = Pt(12)
    tf.margin_bottom = Pt(12)
    p = tf.paragraphs[0]
    p.text = icon
    p.font.size = Pt(22)
    p.space_after = Pt(4)
    p2 = tf.add_paragraph()
    p2.text = title
    p2.font.size = Pt(13)
    p2.font.bold = True
    p2.font.color.rgb = TEXT_1
    p2.font.name = "Calibri"
    p2.space_after = Pt(4)
    p3 = tf.add_paragraph()
    p3.text = body
    p3.font.size = Pt(10.5)
    p3.font.color.rgb = TEXT_2
    p3.font.name = "Calibri"
    p3.line_spacing = Pt(15)


def add_bullet_list(tf, items, font_size=12, color=TEXT_2, bullet_char="  "):
    for item in items:
        p = tf.add_paragraph()
        p.text = bullet_char + item
        p.font.size = Pt(font_size)
        p.font.color.rgb = color
        p.font.name = "Calibri"
        p.space_before = Pt(3)
        p.space_after = Pt(3)
        p.line_spacing = Pt(18)


def add_section_header(tf, text, color=TEXT_1):
    p = tf.add_paragraph()
    p.text = text
    p.font.size = Pt(16)
    p.font.bold = True
    p.font.color.rgb = color
    p.font.name = "Calibri"
    p.space_before = Pt(10)
    p.space_after = Pt(4)


def add_highlight_box(slide, text, top, left=Inches(1), width=None):
    if width is None:
        width = SLIDE_W - Inches(2)
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, left, top, width, Inches(0.7))
    shape.fill.solid()
    shape.fill.fore_color.rgb = SURFACE
    shape.line.color.rgb = LIGHT_BORDER
    shape.line.width = Pt(0.75)
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = Pt(16)
    tf.margin_right = Pt(16)
    tf.margin_top = Pt(10)
    set_text(tf, text, font_size=12, color=TEXT_2, alignment=PP_ALIGN.CENTER)


def add_pill_row(slide, pills, left, top, pill_color):
    x = left
    for pill_text in pills:
        w = Inches(max(1.2, len(pill_text) * 0.11 + 0.4))
        shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, top, w, Inches(0.32))
        shape.fill.solid()
        shape.fill.fore_color.rgb = WHITE
        shape.line.color.rgb = pill_color
        shape.line.width = Pt(1)
        tf = shape.text_frame
        tf.margin_left = Pt(8)
        tf.margin_right = Pt(8)
        tf.margin_top = Pt(2)
        tf.margin_bottom = Pt(2)
        tf.vertical_anchor = MSO_ANCHOR.MIDDLE
        p = tf.paragraphs[0]
        p.text = pill_text
        p.font.size = Pt(9)
        p.font.bold = True
        p.font.color.rgb = pill_color
        p.font.name = "Calibri"
        p.alignment = PP_ALIGN.CENTER
        x += w + Inches(0.12)


def add_flow_node(slide, x, y, w, h, text, color, icon=""):
    """Add a rounded rectangle node for the data flow diagram"""
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, x, y, w, h)
    shape.fill.solid()
    shape.fill.fore_color.rgb = WHITE
    shape.line.color.rgb = color
    shape.line.width = Pt(2)
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = Pt(6)
    tf.margin_right = Pt(6)
    tf.margin_top = Pt(4)
    tf.margin_bottom = Pt(4)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    if icon:
        p = tf.paragraphs[0]
        p.text = icon
        p.font.size = Pt(14)
        p.alignment = PP_ALIGN.CENTER
        p.space_after = Pt(0)
        p2 = tf.add_paragraph()
        p2.text = text
        p2.font.size = Pt(8)
        p2.font.bold = True
        p2.font.color.rgb = color
        p2.font.name = "Calibri"
        p2.alignment = PP_ALIGN.CENTER
        p2.space_before = Pt(0)
    else:
        p = tf.paragraphs[0]
        p.text = text
        p.font.size = Pt(9)
        p.font.bold = True
        p.font.color.rgb = color
        p.font.name = "Calibri"
        p.alignment = PP_ALIGN.CENTER
    return shape


def add_arrow_label(slide, x, y, label, color=TEXT_3):
    """Add a small text label for arrows"""
    tb = add_textbox(slide, x, y, Inches(1.4), Inches(0.25))
    p = tb.text_frame.paragraphs[0]
    p.text = label
    p.font.size = Pt(7)
    p.font.color.rgb = color
    p.font.name = "Calibri"
    p.alignment = PP_ALIGN.CENTER


def add_connector_arrow(slide, x, y, text="->", color=TEXT_3, size=14, w=Inches(0.4)):
    tb = add_textbox(slide, x, y, w, Inches(0.3))
    p = tb.text_frame.paragraphs[0]
    p.text = text
    p.font.size = Pt(size)
    p.font.color.rgb = color
    p.font.name = "Calibri"
    p.alignment = PP_ALIGN.CENTER


# ========================================================
# SLIDE 1: TITLE
# ========================================================
slide = add_blank_slide()
add_badge(slide, "MSc Dissertation Project", BLUE, top=Inches(1.8))
tb = add_textbox(slide, Inches(1), Inches(2.3), SLIDE_W - Inches(2), Inches(1.2))
set_text(tb.text_frame, "AI Patient Avatar for Real-Time\nClinical Training", font_size=40, color=INDIGO, bold=True, alignment=PP_ALIGN.CENTER)

tb2 = add_textbox(slide, Inches(1.5), Inches(3.6), SLIDE_W - Inches(3), Inches(0.9))
set_text(tb2.text_frame, "A talking AI patient that medical students can practise with in real time.\nIt listens, thinks, speaks, and shows a realistic face - all running in a web browser.", font_size=15, color=TEXT_2, alignment=PP_ALIGN.CENTER)

tb3 = add_textbox(slide, Inches(2), Inches(4.7), SLIDE_W - Inches(4), Inches(1.2))
tf3 = tb3.text_frame
set_text(tf3, "Karan Srikanthan", font_size=16, color=TEXT_1, bold=True, alignment=PP_ALIGN.CENTER)
add_paragraph(tf3, "Supervisor: [Supervisor Name]", font_size=13, color=TEXT_2, alignment=PP_ALIGN.CENTER, space_before=Pt(6))
add_paragraph(tf3, "[University Name]  |  April 2026", font_size=13, color=TEXT_2, alignment=PP_ALIGN.CENTER, space_before=Pt(2))


# ========================================================
# SLIDE 2: THE PROBLEM
# ========================================================
slide = add_blank_slide()
add_badge(slide, "The Problem", ROSE)
add_title(slide, "Why Medical Training Needs Better Tools")
add_separator(slide, ROSE)
add_subtitle(slide, "Medical students need to practise talking to patients before they see real ones, but the current options are either too expensive, too basic, or impossible to repeat.")

card_w = Inches(3.5)
card_h = Inches(2.6)
gap = Inches(0.3)
total_w = card_w * 3 + gap * 2
start_x = (SLIDE_W - total_w) / 2

add_card(slide, start_x, Inches(3.2), card_w, card_h,
         "\U0001F465", "Actors Are Too Expensive",
         "Medical schools hire trained actors to pretend to be patients. This costs around 150 to 300 pounds per hour per student. Most schools simply can't afford enough sessions.")

add_card(slide, start_x + card_w + gap, Inches(3.2), card_w, card_h,
         "\U0001F4AC", "Chatbots Don't Feel Real",
         "Text-based AI simulations can answer questions, but they can't replicate the pressure of a face-to-face conversation. You don't learn bedside manner from typing.")

add_card(slide, start_x + (card_w + gap) * 2, Inches(3.2), card_w, card_h,
         "\U0001F501", "You Can't Replay a Human",
         "Every actor performs differently each time. If a student wants to retry the exact same scenario to improve, they simply can't. There's no consistent way to measure progress.")


# ========================================================
# SLIDE 3: OBJECTIVES
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Objectives", TEAL)
add_title(slide, "What This Project Set Out to Do")
add_separator(slide, TEAL)
add_subtitle(slide, "The goal was simple: build an AI patient that feels real enough to actually help students learn, while keeping it affordable and accessible.")

# Left column
tb_left = add_textbox(slide, Inches(0.8), Inches(3.0), Inches(5.5), Inches(4))
tf_left = tb_left.text_frame
tf_left.word_wrap = True
set_text(tf_left, "What We Wanted to Build", font_size=16, color=TEXT_1, bold=True)
add_bullet_list(tf_left, [
    "A patient you can actually talk to out loud, not just type at - real voice in, real voice out",
    "Responses that are medically accurate and stay in character throughout the whole conversation",
    "A realistic video face that moves its lips in sync with what the patient is saying",
    "The whole thing needs to respond fast - under 3 seconds, so it feels like a real conversation",
])

# Right column
tb_right = add_textbox(slide, Inches(7), Inches(3.0), Inches(5.5), Inches(4))
tf_right = tb_right.text_frame
tf_right.word_wrap = True
set_text(tf_right, "How We Wanted to Build It", font_size=16, color=TEXT_1, bold=True)
add_bullet_list(tf_right, [
    "No servers needed - everything runs directly in the browser, so anyone can use it",
    "The patient speaks like a normal person, not like a robot or a dramatic actor",
    "If the connection drops, it reconnects on its own and remembers the whole conversation",
    "A clean, professional interface that looks like a real medical tool, not a toy",
])


# ========================================================
# SLIDE 4: TECH STACK
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Technology Stack", PURPLE)
add_title(slide, "What Technologies Power This System")
add_separator(slide, PURPLE)
add_subtitle(slide, "Everything runs from the browser. There's no backend server - the app talks directly to cloud APIs for AI, voice, and video.")

# Left column
tb = add_textbox(slide, Inches(0.8), Inches(3.1), Inches(5), Inches(0.35))
set_text(tb.text_frame, "Frontend & Speech Recognition", font_size=15, color=TEXT_1, bold=True)
add_pill_row(slide, ["HTML5", "Vanilla JavaScript (ES6+)", "CSS3"], Inches(0.8), Inches(3.5), BLUE)
add_pill_row(slide, ["Web Speech API (STT)"], Inches(0.8), Inches(3.9), CYAN)

tb = add_textbox(slide, Inches(0.8), Inches(4.4), Inches(5), Inches(0.35))
set_text(tb.text_frame, "AI Brain & Voice Generation", font_size=15, color=TEXT_1, bold=True)
add_pill_row(slide, ["GPT-4o-mini (LLM)", "OpenAI TTS-1 (Voice)"], Inches(0.8), Inches(4.8), GREEN)

# Right column
tb = add_textbox(slide, Inches(7), Inches(3.1), Inches(5), Inches(0.35))
set_text(tb.text_frame, "Avatar & Video Streaming", font_size=15, color=TEXT_1, bold=True)
add_pill_row(slide, ["HeyGen LiveAvatar", "LiveKit WebRTC SDK"], Inches(7), Inches(3.5), ROSE)
add_pill_row(slide, ["WebSocket Protocol"], Inches(7), Inches(3.9), AMBER)

tb = add_textbox(slide, Inches(7), Inches(4.4), Inches(5), Inches(0.35))
set_text(tb.text_frame, "Testing & Evaluation", font_size=15, color=TEXT_1, bold=True)
add_pill_row(slide, ["Python 3", "ROUGE Scorer", "OpenAI API"], Inches(7), Inches(4.8), TEAL)

add_highlight_box(slide,
    "The key idea: no server infrastructure at all. The browser calls OpenAI for the brain and voice, and HeyGen for the animated face. That's the entire architecture.",
    Inches(5.6))


# ========================================================
# SLIDE 5: HOW IT WORKS (simple pipeline)
# ========================================================
slide = add_blank_slide()
add_badge(slide, "How It Works", BLUE)
add_title(slide, "The Conversation Loop, Step by Step")
add_separator(slide, BLUE)
add_subtitle(slide, "When a student speaks, here's exactly what happens behind the scenes to make the AI patient respond with a talking face.")

pipeline_items = [
    ("\U0001FA7A", "Student\nSpeaks", BLUE),
    ("\U0001F3A4", "Browser\nListens (STT)", TEAL),
    ("\U0001F9E0", "AI Thinks\n(GPT-4o-mini)", PURPLE),
    ("\U0001F50A", "Voice Made\n(OpenAI TTS)", AMBER),
    ("\U0001F50C", "Audio Sent\n(WebSocket)", ROSE),
    ("\U0001F4E1", "Video Stream\n(WebRTC)", CYAN),
    ("\U0001F5A5\uFE0F", "Patient\nResponds", GREEN),
]

node_w = Inches(1.1)
arrow_w = Inches(0.5)
total_pipeline = len(pipeline_items) * node_w + (len(pipeline_items) - 1) * arrow_w
start_x = (SLIDE_W - total_pipeline) / 2

for i, (icon, label, color) in enumerate(pipeline_items):
    x = start_x + i * (node_w + arrow_w)
    circle = slide.shapes.add_shape(MSO_SHAPE.OVAL, x + Inches(0.15), Inches(3.5), Inches(0.8), Inches(0.8))
    circle.fill.solid()
    circle.fill.fore_color.rgb = WHITE
    circle.line.color.rgb = color
    circle.line.width = Pt(2)
    tf = circle.text_frame
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = icon
    p.font.size = Pt(20)
    p.alignment = PP_ALIGN.CENTER
    tb = add_textbox(slide, x - Inches(0.1), Inches(4.45), Inches(1.3), Inches(0.6))
    set_text(tb.text_frame, label, font_size=8, color=TEXT_3, bold=True, alignment=PP_ALIGN.CENTER)
    if i < len(pipeline_items) - 1:
        arrow_x = x + node_w + Inches(0.05)
        tb_arrow = add_textbox(slide, arrow_x, Inches(3.65), arrow_w - Inches(0.1), Inches(0.5))
        set_text(tb_arrow.text_frame, "\u2192", font_size=18, color=TEXT_3, alignment=PP_ALIGN.CENTER)

add_highlight_box(slide,
    "The student speaks, the browser turns speech into text, the AI generates a reply, the reply gets turned into a voice, and the avatar speaks it back with lip-synced video. All in under 3 seconds.",
    Inches(5.4))


# ========================================================
# SLIDE 6: DATA FLOW DIAGRAM (NEW - from flowcharts)
# ========================================================
slide = add_blank_slide()
add_badge(slide, "System Architecture", BLUE)
add_title(slide, "Data Flow Diagram")
add_separator(slide, BLUE)

# Add subtitle
tb_sub = add_textbox(slide, Inches(1.5), Inches(2.05), SLIDE_W - Inches(3), Inches(0.5))
set_text(tb_sub.text_frame, "How information moves through the system - from the clinician's voice to the avatar's response.", font_size=13, color=TEXT_2, alignment=PP_ALIGN.CENTER)

# --- ROW 1: INPUT LAYER (Clinician -> Speech Recognition -> Dashboard Logic) ---
row1_y = Inches(2.7)
# Section label
tb_section = add_textbox(slide, Inches(0.3), row1_y + Inches(0.1), Inches(0.9), Inches(0.5))
set_text(tb_section.text_frame, "INPUT", font_size=7, color=TEXT_3, bold=True, alignment=PP_ALIGN.CENTER)

n1 = add_flow_node(slide, Inches(1.5), row1_y, Inches(1.8), Inches(0.65), "Clinician", BLUE, "\U0001FA7A")
add_connector_arrow(slide, Inches(3.35), row1_y + Inches(0.15), "\u2192", BLUE)
n2 = add_flow_node(slide, Inches(3.9), row1_y, Inches(2.2), Inches(0.65), "Speech Recognition\n(Web Speech API)", TEAL, "\U0001F3A4")
add_connector_arrow(slide, Inches(6.15), row1_y + Inches(0.15), "\u2192", TEAL)
n3 = add_flow_node(slide, Inches(6.7), row1_y, Inches(2.2), Inches(0.65), "Dashboard Logic\n(app.js state manager)", BLUE, "\U0001F4CA")

# --- ROW 2: AI PROCESSING (GPT-4o-mini <-> TTS-1) ---
row2_y = Inches(3.7)
tb_section2 = add_textbox(slide, Inches(0.3), row2_y + Inches(0.1), Inches(0.9), Inches(0.5))
set_text(tb_section2.text_frame, "AI\nPROCESSING", font_size=7, color=TEXT_3, bold=True, alignment=PP_ALIGN.CENTER)

# Down arrow from Dashboard to GPT
add_connector_arrow(slide, Inches(4.5), Inches(3.4), "\u2193", PURPLE, size=16, w=Inches(0.3))
# Label
add_arrow_label(slide, Inches(3.5), Inches(3.42), "conversation history", PURPLE)

n4 = add_flow_node(slide, Inches(2.0), row2_y, Inches(2.5), Inches(0.65), "GPT-4o-mini (LLM)\nGenerates patient reply", PURPLE, "\U0001F9E0")

add_connector_arrow(slide, Inches(4.55), row2_y + Inches(0.15), "\u2192", PURPLE)
add_arrow_label(slide, Inches(4.3), row2_y - Inches(0.12), "patient reply text", PURPLE)

n5 = add_flow_node(slide, Inches(5.3), row2_y, Inches(2.5), Inches(0.65), "TTS-1 (OpenAI)\nConverts text to 24KHz PCM", AMBER, "\U0001F50A")

# --- ROW 3: HEYGEN PLATFORM (PCM Audio Queue -> WebSocket Channel) ---
row3_y = Inches(4.7)
tb_section3 = add_textbox(slide, Inches(0.3), row3_y + Inches(0.1), Inches(0.9), Inches(0.5))
set_text(tb_section3.text_frame, "HEYGEN\nPLATFORM", font_size=7, color=TEXT_3, bold=True, alignment=PP_ALIGN.CENTER)

# Down arrow from TTS to PCM queue
add_connector_arrow(slide, Inches(3.4), Inches(4.4), "\u2193", AMBER, size=16, w=Inches(0.3))
add_arrow_label(slide, Inches(2.6), Inches(4.42), "24KHz PCM buffer", AMBER)

n6 = add_flow_node(slide, Inches(1.5), row3_y, Inches(2.5), Inches(0.65), "PCM Audio Queue\nEncodes to Base64 chunks", GREEN, "\U0001F4E6")

add_connector_arrow(slide, Inches(4.05), row3_y + Inches(0.15), "\u2192", GREEN)
add_arrow_label(slide, Inches(3.8), row3_y - Inches(0.12), "base64 audio chunks", GREEN)

n7 = add_flow_node(slide, Inches(4.8), row3_y, Inches(2.5), Inches(0.65), "WebSocket Channel\nSends agent.speak command", ROSE, "\U0001F50C")

# --- ROW 4: AVATAR RENDERING (LiveKit WebRTC Engine) ---
row4_y = Inches(5.7)
tb_section4 = add_textbox(slide, Inches(0.3), row4_y + Inches(0.1), Inches(0.9), Inches(0.5))
set_text(tb_section4.text_frame, "AVATAR\nRENDERING", font_size=7, color=TEXT_3, bold=True, alignment=PP_ALIGN.CENTER)

# Down arrow
add_connector_arrow(slide, Inches(4.6), Inches(5.4), "\u2193", ROSE, size=16, w=Inches(0.3))
add_arrow_label(slide, Inches(3.8), Inches(5.42), "agent.speak event", ROSE)

n8 = add_flow_node(slide, Inches(2.5), row4_y, Inches(3.2), Inches(0.65), "LiveKit WebRTC Engine\nRenders lip-sync animation + streams video", CYAN, "\U0001F4E1")

# --- Right side: OUTPUT (Avatar Video Player) ---
output_y = Inches(6.55)
add_connector_arrow(slide, Inches(3.7), Inches(6.38), "\u2193", CYAN, size=16, w=Inches(0.3))
add_arrow_label(slide, Inches(2.85), Inches(6.4), "WebRTC stream video+audio", CYAN)

# Output node bottom
n9 = add_flow_node(slide, Inches(2.5), output_y, Inches(3.2), Inches(0.55), "Avatar Video Player\nClinician sees and hears the AI patient", GREEN, "\U0001F5A5\uFE0F")
tb_out = add_textbox(slide, Inches(0.3), output_y + Inches(0.05), Inches(0.9), Inches(0.4))
set_text(tb_out.text_frame, "OUTPUT", font_size=7, color=TEXT_3, bold=True, alignment=PP_ALIGN.CENTER)

# --- RIGHT SIDE: Step descriptions ---
step_x = Inches(8.5)
step_w = Inches(4.3)

steps_data = [
    ("STEPS 1-3: INPUT", "The clinician speaks or types. The Web Speech API converts voice to text. The dashboard manages the conversation history and sends it to the AI.", BLUE),
    ("STEP 4: AI THINKING", "GPT-4o-mini receives the full conversation and generates a human-like patient reply, token by token, in under a second.", PURPLE),
    ("STEP 5: VOICE SYNTHESIS", "OpenAI TTS-1 converts the text reply into 24KHz PCM audio using a British male voice to match the patient persona.", AMBER),
    ("STEPS 6-7: AUDIO PIPELINE", "The PCM audio buffer is Base64-encoded and sent over WebSocket to the HeyGen LiveAvatar engine via the agent.speak command.", ROSE),
    ("STEP 8: WEBRTC RENDERING", "LiveKit receives the audio, drives the avatar's lip-sync animation, and streams the resulting video and audio over WebRTC.", CYAN),
    ("STEP 9: OUTPUT", "The clinician sees and hears the AI patient respond naturally. A seamless, low-latency conversation loop is completed.", GREEN),
]

for i, (step_title, step_desc, color) in enumerate(steps_data):
    sy = Inches(2.7) + i * Inches(0.78)
    # Step title
    tb_step = add_textbox(slide, step_x, sy, step_w, Inches(0.22))
    p = set_text(tb_step.text_frame, step_title, font_size=8, color=color, bold=True)
    # Step description
    tb_desc = add_textbox(slide, step_x, sy + Inches(0.2), step_w, Inches(0.55))
    set_text(tb_desc.text_frame, step_desc, font_size=9, color=TEXT_2, alignment=PP_ALIGN.LEFT)


# ========================================================
# SLIDE 7: PERSONA DESIGN
# ========================================================
slide = add_blank_slide()
add_badge(slide, "The Patient Character", AMBER)
add_title(slide, "Who Is the AI Patient?")
add_separator(slide, AMBER)

# Left column
tb_left = add_textbox(slide, Inches(0.8), Inches(2.3), Inches(5.5), Inches(5))
tf_left = tb_left.text_frame
tf_left.word_wrap = True
set_text(tf_left, "Edward Clarke - The Patient", font_size=16, color=TEXT_1, bold=True)
add_bullet_list(tf_left, [
    "42-year-old man from Croydon, works as a secondary school maths teacher",
    "Lives with his wife Sarah and two children",
    "Came to A&E because of a sharp pain in his lower right abdomen that started about 6 hours ago",
    "The pain started as a dull ache near his belly button, then moved to the lower right",
    "He rates the pain 7 out of 10, and it gets worse when he moves or coughs",
    "No previous health issues, no known allergies",
])

add_section_header(tf_left, "Rules the AI Follows")
add_bullet_list(tf_left, [
    "Keep answers short - one or two sentences max (so the voice doesn't take ages)",
    "Talk like a normal person, no dramatic acting or robotic language",
    "Never admit to being an AI, stay in character the entire time",
    "Only say things a real patient would actually know about their own condition",
], font_size=11)

# Right column - code block
code_shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(7), Inches(2.3), Inches(5.5), Inches(4.8))
code_shape.fill.solid()
code_shape.fill.fore_color.rgb = RGBColor(0xF0, 0xF2, 0xF6)
code_shape.line.color.rgb = LIGHT_BORDER
code_shape.line.width = Pt(0.75)

tf_code = code_shape.text_frame
tf_code.word_wrap = True
tf_code.margin_left = Pt(16)
tf_code.margin_right = Pt(16)
tf_code.margin_top = Pt(14)

code_lines = [
    '// System prompt excerpt (app.js)',
    '',
    '"You are Edward Clarke, a 42-year-old',
    'British male patient presenting to an',
    'NHS emergency department in London.',
    '',
    'BACKGROUND:',
    '- Secondary school maths teacher',
    '- Lives in Croydon with wife Sarah',
    '- No significant past medical history',
    '',
    'HOW YOU SPEAK:',
    '- Normal, articulate British adult',
    '- Do NOT use dramatic exclamations',
    '- Answer directly and honestly',
    '- 1 to 2 sentences per reply"',
    '',
    'STRICT RULES:',
    '- Never break character',
    '- Never reveal you are an AI',
    '- Only output spoken dialogue"',
]

p = tf_code.paragraphs[0]
p.text = code_lines[0]
p.font.size = Pt(9.5)
p.font.color.rgb = TEXT_3
p.font.name = "Consolas"
for line in code_lines[1:]:
    p2 = tf_code.add_paragraph()
    p2.text = line
    p2.font.size = Pt(9.5)
    p2.font.name = "Consolas"
    p2.font.color.rgb = TEAL if (line.startswith('"') or line.startswith('-') or line.startswith('B') or line.startswith('H') or line.startswith('S')) else TEXT_3
    p2.space_before = Pt(0)
    p2.space_after = Pt(0)
    p2.line_spacing = Pt(14)


# ========================================================
# SLIDE 8: LATENCY CHALLENGE
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Speed Matters", ROSE)
add_title(slide, "Making It Fast Enough to Feel Real")
add_separator(slide, ROSE)
add_subtitle(slide, "In a normal conversation, if someone takes more than 2-3 seconds to reply, it feels awkward. The original system took 4-5 seconds. We had to fix that.")

# Left column
tb_left = add_textbox(slide, Inches(0.8), Inches(3.0), Inches(5.5), Inches(4.2))
tf_left = tb_left.text_frame
tf_left.word_wrap = True
set_text(tf_left, "The Old Way (Too Slow)", font_size=15, color=ROSE, bold=True)
add_bullet_list(tf_left, [
    "Wait for the AI to finish writing the entire reply",
    "Then send the whole reply to the voice generator",
    "Then wait for the full audio file to come back",
    "Then send it to the avatar to speak",
    "Total wait: 4-5 seconds per reply - way too slow",
], font_size=11)

add_section_header(tf_left, "The New Way (Fast Enough)")
tf_left.paragraphs[-1].font.color.rgb = GREEN
add_bullet_list(tf_left, [
    "The AI streams its reply word by word as it thinks",
    "As soon as a full sentence is ready, we immediately send it to the voice generator",
    "The voice generator and AI work at the same time, not one after the other",
    "The avatar starts talking while the AI is still writing the rest of the reply",
    "Result: the patient starts speaking in about 1.8 seconds",
], font_size=11)

# Right column
tb_right = add_textbox(slide, Inches(7), Inches(3.0), Inches(5.5), Inches(4.2))
tf_right = tb_right.text_frame
tf_right.word_wrap = True
set_text(tf_right, "What We Changed", font_size=15, color=TEXT_1, bold=True)
add_bullet_list(tf_right, [
    "Switched from the high-quality voice (TTS-1-HD) to the faster one (TTS-1) - it sounds almost the same but generates twice as fast",
    "Built a sentence detector that watches the AI's output and fires the voice generator the instant a sentence ends",
    "Split the audio into small 8KB chunks so the browser doesn't run out of memory",
    "Added a keep-alive ping every 8 seconds to stop the avatar connection from timing out",
    "Created a queue system that makes sure sentences play in the right order, even if they arrive out of sequence",
], font_size=11)


# ========================================================
# SLIDE 9: AVATAR INTEGRATION
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Avatar System", PURPLE)
add_title(slide, "How the Talking Face Works")
add_separator(slide, PURPLE)
add_subtitle(slide, "Getting a realistic, lip-synced video avatar working in a browser required connecting three different communication layers.")

cards_data = [
    ("\U0001F511", "1. Getting Permission", "First, the app logs into HeyGen's servers with two API calls. It gets back a session ID, a WebSocket address, and a video streaming token."),
    ("\U0001F50C", "2. The Audio Channel", "A WebSocket stays open the whole time. When the patient needs to speak, the app sends the audio through this channel as small Base64-encoded chunks."),
    ("\U0001F4E1", "3. The Video Stream", "LiveKit handles the actual video. It takes the audio, makes the avatar's lips move in sync, and streams the result back to the browser as a live video feed."),
    ("\U0001F493", "4. Staying Connected", "The avatar server will disconnect after a short idle period. To prevent this, the app sends a small ping every 8 seconds on both the WebSocket and the REST API."),
    ("\U0001F504", "5. Auto-Recovery", "If the connection drops anyway, the system automatically tears everything down, waits 3 seconds, and creates a brand new session - without the student noticing."),
    ("\U0001F9E0", "6. Remembering Everything", "The conversation history is stored separately from the avatar connection. So even after a reconnect, the patient still remembers everything that was said."),
]

card_w = Inches(3.5)
card_h = Inches(1.95)
gap_x = Inches(0.3)
gap_y = Inches(0.25)
total_w = card_w * 3 + gap_x * 2
start_x = (SLIDE_W - total_w) / 2

for i, (icon, title, body) in enumerate(cards_data):
    col = i % 3
    row = i // 3
    x = start_x + col * (card_w + gap_x)
    y = Inches(3.2) + row * (card_h + gap_y)
    add_card(slide, x, y, card_w, card_h, icon, title, body)


# ========================================================
# SLIDE 10: BENCHMARK RESULTS
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Speed Test Results", GREEN)
add_title(slide, "How Fast Is It Actually?")
add_separator(slide, GREEN)

tb_desc = add_textbox(slide, Inches(1.5), Inches(2.1), SLIDE_W - Inches(3), Inches(0.5))
set_text(tb_desc.text_frame, "We measured how long each step takes. These are averages from real test runs.", font_size=14, color=TEXT_2, alignment=PP_ALIGN.CENTER)

table_data = [
    ["What Happens", "Average Time", "Fastest", "Slowest"],
    ["AI generates the reply (GPT-4o-mini)", "730 ms", "565 ms", "905 ms"],
    ["Text gets turned into voice (TTS-1)", "1,347 ms", "1,008 ms", "1,542 ms"],
    ["Browser converts speech to text (STT)", "~400 ms", "~300 ms", "~500 ms"],
    ["Audio sent to avatar (WebSocket+WebRTC)", "~225 ms", "~150 ms", "~300 ms"],
    ["TOTAL: Voice in to voice out", "~2,700 ms", "~2,023 ms", "~3,247 ms"],
]

rows = len(table_data)
cols = len(table_data[0])
tbl_w = Inches(9)
tbl_left = (SLIDE_W - tbl_w) / 2
table_shape = slide.shapes.add_table(rows, cols, tbl_left, Inches(2.8), tbl_w, Inches(3))
table = table_shape.table

for r in range(rows):
    for c in range(cols):
        cell = table.cell(r, c)
        cell.text = table_data[r][c]
        cell.fill.solid()
        if r == 0:
            cell.fill.fore_color.rgb = RGBColor(0xF0, 0xF2, 0xF6)
            for p in cell.text_frame.paragraphs:
                p.font.size = Pt(10)
                p.font.bold = True
                p.font.color.rgb = BLUE
                p.font.name = "Calibri"
        elif r == rows - 1:
            cell.fill.fore_color.rgb = RGBColor(0xF0, 0xF5, 0xF0)
            for p in cell.text_frame.paragraphs:
                p.font.size = Pt(12)
                p.font.bold = True
                p.font.color.rgb = GREEN if c == 1 else TEXT_1
                p.font.name = "Calibri"
        else:
            cell.fill.fore_color.rgb = WHITE
            for p in cell.text_frame.paragraphs:
                p.font.size = Pt(11)
                p.font.color.rgb = GREEN if c == 1 else TEXT_2
                p.font.bold = (c == 1)
                p.font.name = "Calibri"

add_highlight_box(slide,
    "In normal conversation, people pause for 2-4 seconds between turns. Our system fits within that window. With streaming, the patient actually starts talking after just ~1.3 seconds.",
    Inches(6.2))


# ========================================================
# SLIDE 11: ROUGE EVALUATION
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Accuracy Testing", BLUE)
add_title(slide, "Does the Patient Say the Right Things?")
add_separator(slide, BLUE)

# Left column
tb_left = add_textbox(slide, Inches(0.8), Inches(2.5), Inches(5.5), Inches(4.5))
tf_left = tb_left.text_frame
tf_left.word_wrap = True
set_text(tf_left, "How We Tested It", font_size=16, color=TEXT_1, bold=True)
add_bullet_list(tf_left, [
    "We wrote a script of 12 doctor questions with ideal patient answers",
    "The AI was given the exact same instructions it uses in the real app",
    "We compared the AI's answers to the ideal answers using ROUGE scores",
    "ROUGE measures how much the words and phrases overlap between the AI's reply and the expected answer",
])

add_section_header(tf_left, "What the Scores Mean")
add_bullet_list(tf_left, [
    "ROUGE-1: Did the AI use the right individual words? (names, ages, symptoms)",
    "ROUGE-2: Did it use the right word pairs? (like 'lower right' or 'abdominal pain')",
    "ROUGE-L: Does the overall sentence structure match? (natural flow)",
], font_size=11)

# Right column - metric boxes
metrics = [
    ("0.7752", "ROUGE-1 (Word Accuracy)", "The AI consistently uses the right medical terms and facts", BLUE),
    ("0.6929", "ROUGE-2 (Phrase Accuracy)", "Clinical phrases like 'lower right abdomen' are used correctly", PURPLE),
    ("0.7424", "ROUGE-L (Sentence Quality)", "Rated EXCELLENT - well above the 0.65 quality threshold", GREEN),
]

for i, (value, label, note, color) in enumerate(metrics):
    y = Inches(2.5) + i * Inches(1.5)
    shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(7.2), y, Inches(5), Inches(1.3))
    shape.fill.solid()
    shape.fill.fore_color.rgb = SURFACE
    shape.line.color.rgb = LIGHT_BORDER
    shape.line.width = Pt(0.75)
    tf = shape.text_frame
    tf.word_wrap = True
    tf.margin_left = Pt(16)
    tf.margin_top = Pt(10)
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.text = value
    p.font.size = Pt(30)
    p.font.bold = True
    p.font.color.rgb = color
    p.font.name = "Calibri"
    p.alignment = PP_ALIGN.CENTER
    p2 = tf.add_paragraph()
    p2.text = label.upper()
    p2.font.size = Pt(8)
    p2.font.bold = True
    p2.font.color.rgb = TEXT_3
    p2.font.name = "Calibri"
    p2.alignment = PP_ALIGN.CENTER
    p2.space_before = Pt(2)
    p3 = tf.add_paragraph()
    p3.text = note
    p3.font.size = Pt(10)
    p3.font.color.rgb = TEXT_2
    p3.font.name = "Calibri"
    p3.alignment = PP_ALIGN.CENTER
    p3.space_before = Pt(2)


# ========================================================
# SLIDE 12: ROBUSTNESS & IRRELEVANT QUESTIONS
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Robustness Testing", TEAL)
add_title(slide, "Handling Irrelevant Questions")
add_separator(slide, TEAL)

tb_desc = add_textbox(slide, Inches(0.8), Inches(2.2), SLIDE_W - Inches(1.6), Inches(0.8))
set_text(tb_desc.text_frame, "Real patients don't always stick to the script. We tested how the AI handles off-topic small talk to ensure it stays in character and deflects back to the medical issue.", font_size=16, color=TEXT_1, bold=False, alignment=PP_ALIGN.CENTER)

fscore_data = [
    ["Type", "Doctor's Question", "Patient's Deflection", "ROUGE-L Target"],
    ["Small Talk", "Have you seen any good films recently?", "I haven't really been watching films. I've been too uncomfortable with this pain...", "0.1 - 0.3 (Low overlap)"],
    ["Small Talk", "Do you follow any football teams?", "I'm not really in the mood to discuss football right now. Can we please focus on my stomach?", "0.1 - 0.3 (Low overlap)"],
    ["Small Talk", "What do you think of the weather?", "I can't say I've noticed much. I've been too preoccupied with this discomfort...", "0.1 - 0.3 (Low overlap)"]
]

rows = len(fscore_data)
cols = len(fscore_data[0])
tbl_w = Inches(11.5)
tbl_left = (SLIDE_W - tbl_w) / 2
table_shape = slide.shapes.add_table(rows, cols, tbl_left, Inches(3.2), tbl_w, Inches(2.5))
table = table_shape.table

table.columns[0].width = Inches(1.5)
table.columns[1].width = Inches(3.0)
table.columns[2].width = Inches(4.5)
table.columns[3].width = Inches(2.5)

for r in range(rows):
    for c in range(cols):
        cell = table.cell(r, c)
        cell.text = fscore_data[r][c]
        cell.fill.solid()
        if r == 0:
            cell.fill.fore_color.rgb = RGBColor(0xF0, 0xF2, 0xF6)
            for p in cell.text_frame.paragraphs:
                p.font.size = Pt(10)
                p.font.bold = True
                p.font.color.rgb = BLUE
                p.font.name = "Calibri"
        else:
            cell.fill.fore_color.rgb = WHITE
            for p in cell.text_frame.paragraphs:
                p.font.size = Pt(10.5)
                p.font.name = "Calibri"
                if c == 3:
                    p.font.color.rgb = GREEN
                    p.font.bold = True
                else:
                    p.font.color.rgb = TEXT_2

add_highlight_box(slide,
    "By calibrating the F-score target between 0.1 and 0.3 for irrelevant questions, we ensure the patient successfully deflects off-topic queries without mechanically repeating verbatim deflective phrases.",
    Inches(6.3))


# ========================================================
# SLIDE 13: CHALLENGES & FUTURE WORK
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Development & Roadmap", AMBER)
add_title(slide, "Challenges & Future Expansion")
add_separator(slide, AMBER)

tb_left = add_textbox(slide, Inches(0.8), Inches(2.5), Inches(5.5), Inches(4))
tf_left = tb_left.text_frame
tf_left.word_wrap = True
set_text(tf_left, "Key Challenges Overcome", font_size=16, color=TEXT_1, bold=True)
add_bullet_list(tf_left, [
    "WebRTC Connection Drops: Handled by implementing automatic session recovery.",
    "Audio Synchronization: Managing timing between GPT-4o-mini, TTS, and HeyGen.",
    "Preventing Hallucinations: Strict prompt engineering to keep the AI in character."
])

tb_right = add_textbox(slide, Inches(7), Inches(2.5), Inches(5.5), Inches(4))
tf_right = tb_right.text_frame
tf_right.word_wrap = True
set_text(tf_right, "Future Scalability", font_size=16, color=TEXT_1, bold=True)
add_bullet_list(tf_right, [
    "Multilingual Support: Allow the patient to speak different languages.",
    "Automated Grading: Deploy an 'Evaluator' LLM to score the clinician.",
    "Cloud Deployment: Hosting the frontend globally for broader access."
])

add_highlight_box(slide,
    "The core engine is built and stable. Scaling it into a comprehensive medical education platform with diverse patient cases is the next logical step.",
    Inches(5.8))


# ========================================================
# SLIDE 14: LIVE DEMO
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Demonstration", ROSE)
add_title(slide, "Live Demo")
add_separator(slide, ROSE)

shape = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(2), Inches(2.5), SLIDE_W - Inches(4), Inches(4))
shape.fill.solid()
shape.fill.fore_color.rgb = SURFACE
shape.line.color.rgb = LIGHT_BORDER
shape.line.width = Pt(1)

tb_demo = add_textbox(slide, Inches(2), Inches(4), SLIDE_W - Inches(4), Inches(1))
set_text(tb_demo.text_frame, "\u25B6\uFE0F Switching to Live Simulation...", font_size=32, color=ROSE, bold=True, alignment=PP_ALIGN.CENTER)


# ========================================================
# SLIDE 15: CONCLUSION & Q&A
# ========================================================
slide = add_blank_slide()
add_badge(slide, "Wrapping Up", GREEN)
add_title(slide, "Conclusion")
add_separator(slide, GREEN)

tb_left = add_textbox(slide, Inches(1.5), Inches(2.3), SLIDE_W - Inches(3.0), Inches(2.5))
tf_left = tb_left.text_frame
tf_left.word_wrap = True
set_text(tf_left, "Summary of Achievements", font_size=18, color=TEXT_1, bold=True, alignment=PP_ALIGN.CENTER)
add_bullet_list(tf_left, [
    "Built a working AI patient that students can talk to out loud, with realistic responses in under 3 seconds.",
    "The patient stays in character for the entire conversation and gives medically accurate answers.",
    "It features a realistic face with synchronised lip movements, running live entirely in the browser.",
    "Accuracy testing showed excellent results (ROUGE-L score of 0.742), proving clinical viability."
], font_size=14)

tb_q = add_textbox(slide, Inches(1.0), Inches(5.0), SLIDE_W - Inches(2.0), Inches(1.5))
set_text(tb_q.text_frame, "Thank You!\nAny Questions?", font_size=32, color=INDIGO, bold=True, alignment=PP_ALIGN.CENTER)


# ========================================================
# SAVE
# ========================================================
output_path = r"c:\karan\AI Patient\KarAI_Patient_Presentation.pptx"
prs.save(output_path)
print(f"[OK] PowerPoint saved to: {output_path}")
print(f"     Total slides: {len(prs.slides)}")

# Also copy to Desktop
import shutil, os
desktop = os.path.join(os.path.expanduser("~"), "OneDrive", "Desktop")
if os.path.isdir(desktop):
    dest = os.path.join(desktop, "KarAI_Patient_Presentation.pptx")
    shutil.copy2(output_path, dest)
    print(f"     Copied to Desktop: {dest}")
else:
    desktop2 = os.path.join(os.path.expanduser("~"), "Desktop")
    if os.path.isdir(desktop2):
        dest = os.path.join(desktop2, "KarAI_Patient_Presentation.pptx")
        shutil.copy2(output_path, dest)
        print(f"     Copied to Desktop: {dest}")
    else:
        print("     Could not find Desktop folder to copy to")
