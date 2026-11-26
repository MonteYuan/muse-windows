#!/usr/bin/env python3
"""生成 assets/icon.png 和 assets/icon.ico（构建时用，仓库里不存二进制图标）"""
from PIL import Image, ImageDraw, ImageFont
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets")
os.makedirs(OUT, exist_ok=True)

size = 512
img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([8, 8, size - 8, size - 8], radius=110, fill=(79, 70, 229, 255))
d.ellipse([size * 0.62, size * 0.08, size * 0.95, size * 0.41], fill=(124, 58, 237, 255))
try:
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 280)
except Exception:
    try:
        font = ImageFont.truetype("DejaVuSans-Bold.ttf", 280)
    except Exception:
        font = ImageFont.load_default()
bbox = d.textbbox((0, 0), "M", font=font)
w = bbox[2] - bbox[0]
h = bbox[3] - bbox[1]
d.text(((size - w) / 2 - bbox[0], (size - h) / 2 - bbox[1] - 10), "M", font=font, fill=(255, 255, 255, 255))
img.save(os.path.join(OUT, "icon.png"))
img.save(os.path.join(OUT, "icon.ico"), sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
print("icon generated:", os.path.join(OUT, "icon.png"))
