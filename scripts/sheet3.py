"""Contact sheet, three per row, labelled. usage: python scripts/sheet3.py OUT IMG..."""
import sys, os; from PIL import Image, ImageDraw
out, *fs = sys.argv[1:]; w, h = 620, 349; im = Image.new('RGB', (w * 3, h * ((len(fs) + 2) // 3))); d = ImageDraw.Draw(im)
for i, f in enumerate(fs): x, y = i % 3 * w, i // 3 * h; im.paste(Image.open(f).convert('RGB').resize((w, h)), (x, y)); d.text((x + 8, y + 6), os.path.basename(f), fill='#fff', stroke_width=2, stroke_fill='#000')
im.save(out, quality=88)
