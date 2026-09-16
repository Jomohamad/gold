import base64, pathlib

db = pathlib.Path(r"C:\Users\abdos\Desktop\gold\src\lib\db.ts")
lines = db.read_text(encoding="utf-8").split("\n")

out = []
out.append("TOTAL=%(n)d" % {"n": len(lines)})
out.append("CRLF=%(c)d LF=%(f)d" % {"c": db.read_text(encoding="utf-8").count("\r\n"), "f": db.read_text(encoding="utf-8").count("\n")})

# 1-based lines 643..840 inclusive -> 0-based 642..839
seg = lines[642:840]
raw = "\n".join("{0:>4}: {1}".format(i + 643, lines[i]) for i in range(642, 840))
out.append("--- BASE64 of exact region 643..840 (decode to read truth fully) ---")
b64 = base64.b64encode(raw.encode("utf-8")).decode("ascii")
out.append(b64)

payload = "\n".join(out)
print(payload)
