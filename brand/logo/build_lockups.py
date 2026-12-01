import json, os, re

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.path.join(SCRIPT_DIR, "font")
data = json.load(open(os.path.join(FONT_DIR, "glyphs.json")))
UPM = data["upm"]
GLYPHS = data["paths"]   # list of (ch, xoff, d)
WORD_W = data["total"]
CAP_M = 720.0
INK = "#14130f"

B_PATH = open(os.path.join(SCRIPT_DIR, "concepts/concept-b-symbol.svg")).read()
B_D = re.search(r'd="([^"]+)"', B_PATH).group(1)

A_SHAPES = (
    '<rect x="121" y="40" width="14" height="176"/>'
    '<rect x="156" y="58" width="17" height="17" transform="rotate(28 164.5 66.5)"/>'
    '<rect x="84" y="112" width="18" height="18" transform="rotate(-18 93 121)"/>'
    '<rect x="116" y="192" width="24" height="24"/>'
)

# symbol geometry, measured in each symbol's own 256-unit coordinate space
SYMS = {
    "b": dict(d=B_D, kind="path", x0=43.0, x1=213.0, baseline=204.0, top=29.49),
    "a": dict(d=A_SHAPES, kind="raw", x0=81.7, x1=176.0, baseline=216.0, top=40.0),
}

def wordmark_group(scale, tx, ty, color=INK):
    parts = [f'<path d="{d}" transform="translate({xoff},0)"/>' for ch, xoff, d in GLYPHS]
    return f'<g fill="{color}" transform="translate({tx:.3f},{ty:.3f}) scale({scale:.6f},{-scale:.6f})">{"".join(parts)}</g>'

def symbol_group(sym, scale, tx, ty, color=INK):
    y0 = ty - sym["baseline"] * scale
    if sym["kind"] == "path":
        body = f'<path d="{sym["d"]}" fill-rule="evenodd"/>'
    else:
        body = sym["d"]
    return f'<g fill="{color}" transform="translate({tx:.3f},{y0:.3f}) scale({scale:.6f})">{body}</g>'

def make_horizontal(key, target_cap, gap_ratio, pad, out, bg=None, color=INK):
    sym = SYMS[key]
    cap_h = sym["baseline"] - sym["top"]
    scale_sym = target_cap / cap_h
    scale_word = target_cap / CAP_M
    baseline_y = pad + target_cap
    sym_w = (sym["x1"] - sym["x0"]) * scale_sym
    tx_sym = pad - sym["x0"] * scale_sym
    gap = gap_ratio * target_cap
    tx_word = pad + sym_w + gap
    sym_g = symbol_group(sym, scale_sym, tx_sym, baseline_y, color)
    word_g = wordmark_group(scale_word, tx_word, baseline_y, color)
    total_w = tx_word + WORD_W * scale_word + pad
    top_margin = pad * 0.5
    total_h = baseline_y + pad * 0.6
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total_w:.1f} {total_h:.1f}">\n'
        + f"<title>Meridian — horizontal lockup</title>\n"
        + (f'<rect width="100%" height="100%" fill="{bg}"/>\n' if bg else "")
        + f"{sym_g}\n{word_g}\n</svg>\n"
    )
    open(out, "w").write(svg)
    return total_w, total_h

def make_stacked(key, sym_target_h, target_cap_word, gap, pad, out, bg=None, color=INK):
    sym = SYMS[key]
    cap_h = sym["baseline"] - sym["top"]
    scale_sym = sym_target_h / cap_h
    scale_word = target_cap_word / CAP_M
    word_w = WORD_W * scale_word
    sym_w = (sym["x1"] - sym["x0"]) * scale_sym
    total_w = max(word_w, sym_w) + pad * 2
    center_x_sym_space = (sym["x0"] + sym["x1"]) / 2
    cx = total_w / 2
    tx_sym = cx - center_x_sym_space * scale_sym
    sym_baseline_y = pad + sym_target_h
    word_baseline_y = sym_baseline_y + gap + target_cap_word
    sym_g = symbol_group(sym, scale_sym, tx_sym, sym_baseline_y, color)
    tx_word = (total_w - word_w) / 2
    word_g = wordmark_group(scale_word, tx_word, word_baseline_y, color)
    total_h = word_baseline_y + pad * 0.6
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total_w:.1f} {total_h:.1f}">\n'
        + f"<title>Meridian — stacked lockup</title>\n"
        + (f'<rect width="100%" height="100%" fill="{bg}"/>\n' if bg else "")
        + f"{sym_g}\n{word_g}\n</svg>\n"
    )
    open(out, "w").write(svg)
    return total_w, total_h

if __name__ == "__main__":
    out_dir = os.path.join(SCRIPT_DIR, "final")
    os.makedirs(out_dir, exist_ok=True)
    make_horizontal("b", 200, 0.34, 40, os.path.join(out_dir, "b-horizontal.svg"))
    make_horizontal("a", 200, 0.34, 40, os.path.join(out_dir, "a-horizontal.svg"))
    make_stacked("b", 190, 170, 34, 40, os.path.join(out_dir, "b-stacked.svg"))
    make_stacked("a", 230, 170, 30, 40, os.path.join(out_dir, "a-stacked.svg"))
    print("done")
