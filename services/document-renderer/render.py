"""Deterministic XLSX/PNG rendering of reviewed semantic document contracts."""
import json
import math
import os
import re
import sys
import unicodedata
from pathlib import Path

from openpyxl import Workbook
from openpyxl.drawing.image import Image as SheetImage
from openpyxl.styles import Alignment, Font, PatternFill
from PIL import Image, ImageDraw, ImageFont, features


def text(value):
    return str(value or "")[:2000]


def graph(contract):
    kind = contract.get("document_type")
    if kind == "org_chart":
        nodes = contract.get("nodes", [])
        if not 1 <= len(nodes) <= 100:
            raise ValueError("ORG_NODE_LIMIT")
        by = {n["id"]: n for n in nodes}
        if len(by) != len(nodes):
            raise ValueError("DUPLICATE_ID")
        roots = [n for n in nodes if n.get("parent_id") is None]
        if len(roots) != 1:
            raise ValueError("SINGLE_ROOT_REQUIRED")
        children = {key: [] for key in by}
        for n in nodes:
            parent = n.get("parent_id")
            if parent is not None:
                if parent not in by:
                    raise ValueError("MISSING_PARENT")
                children[parent].append(n["id"])
        positions, seen, leaf = {}, set(), [0]

        def walk(key, depth):
            if key in seen:
                raise ValueError("ORG_CYCLE")
            seen.add(key)
            for child in children[key]:
                walk(child, depth + 1)
            x = sum(positions[k][0] for k in children[key]) / len(children[key]) if children[key] else leaf[0]
            if not children[key]:
                leaf[0] += 1
            positions[key] = (x, depth)

        walk(roots[0]["id"], 0)
        if len(seen) != len(nodes):
            raise ValueError("DISCONNECTED_OR_CYCLIC_ORG")
        labels = {n["id"]: "\n".join(text(n.get(k)) for k in ("label", "person", "department") if n.get(k)) for n in nodes}
        edges = [(n["parent_id"], n["id"], "") for n in nodes if n.get("parent_id") is not None]
        headers = ["ID", "Reports to", "Role", "Person", "Department", "Type"]
        rows = [[n.get(k, "") for k in ("id", "parent_id", "label", "person", "department", "type")] for n in nodes]
    elif kind == "sop":
        nodes = contract.get("steps", [])
        if not 1 <= len(nodes) <= 100:
            raise ValueError("SOP_STEP_LIMIT")
        by = {n["step_no"]: n for n in nodes}
        if len(by) != len(nodes):
            raise ValueError("DUPLICATE_STEP")
        nodes = sorted(nodes, key=lambda n: n["step_no"])
        def lane_label(node):
            role = str(node.get("role") or "Unassigned").strip()
            department = str(node.get("department") or "").strip()
            return f"{department} / {role}" if department and department.casefold() != role.casefold() else role
        lanes = list(dict.fromkeys(lane_label(n) for n in nodes))
        first_step = nodes[0]["step_no"]
        positions = {"START": (lanes.index(lane_label(nodes[0])), 0)}
        positions.update({n["step_no"]: (lanes.index(lane_label(n)), i + 1) for i, n in enumerate(nodes)})
        positions["END"] = (lanes.index(lane_label(nodes[-1])), len(nodes) + 1)
        labels = {"START": "START"}
        labels.update({n["step_no"]: f'{n["step_no"]}. {text(n.get("action"))}' for n in nodes})
        labels["END"] = "END"
        edges = [("START", first_step, "")]
        for n in nodes:
            targets = n.get("next_steps", [])
            if not targets or any(t != "END" and t not in by for t in targets):
                raise ValueError("INVALID_SOP_TARGET")
            branches = n.get("branches", [])
            if n.get("step_type") == "decision":
                if len(branches) < 2 or {b.get("next_step", b.get("target")) for b in branches} != set(targets):
                    raise ValueError("INVALID_BRANCHES")
                edges.extend((n["step_no"], b.get("next_step", b.get("target")), text(b.get("condition"))) for b in branches)
            else:
                edges.extend((n["step_no"], t, "") for t in targets)
        reachable = {nodes[0]["step_no"]}
        can_end = {"END"}
        for _ in range(len(nodes) + 1):
            reachable.update(b for a, b, _ in edges if a in reachable)
            can_end.update(a for a, b, _ in edges if b in can_end)
        if any(k not in reachable or k not in can_end for k in by):
            raise ValueError("UNREACHABLE_OR_NONTERMINATING_SOP")
        headers = ["Step", "Type", "Action", "Role", "Department", "Decision", "Next", "Branches"]
        rows = [[n.get(k, "") for k in ("step_no", "step_type", "action", "role", "department", "decision")] + [json.dumps(n.get("next_steps", []), ensure_ascii=False), json.dumps(n.get("branches", []), ensure_ascii=False)] for n in nodes]
    else:
        raise ValueError("UNSUPPORTED_DOCUMENT_TYPE")
    if any(not label.strip() for label in labels.values()):
        raise ValueError("EMPTY_LABEL")
    return kind, positions, labels, edges, headers, rows


def render(payload, xlsx_path, png_path):
    c = payload["contract"]
    if c.get("status") != "ready" or c.get("contract_version") != "2.0":
        raise ValueError("READY_V2_CONTRACT_REQUIRED")
    kind, positions, labels, edges, headers, rows = graph(c)
    if not features.check("raqm"):
        raise RuntimeError("MYANMAR_SHAPING_UNAVAILABLE")
    font_path = os.environ.get("PANELLIST_FONT", "/usr/share/fonts/truetype/noto/NotoSansMyanmar-Regular.ttf")
    font = ImageFont.truetype(font_path, 22)
    small = ImageFont.truetype(font_path, 18)
    latin_path = os.environ.get("PANELLIST_LATIN_FONT", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
    latin = ImageFont.truetype(latin_path, 22)
    latin_small = ImageFont.truetype(latin_path, 18)
    scratch = ImageDraw.Draw(Image.new("RGB", (1, 1)))

    def runs(label, compact=False):
        for run in re.findall(r"[\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]+|[^\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]+", label):
            myanmar = bool(re.match(r"[\u1000-\u109f\uaa60-\uaa7f\ua9e0-\ua9ff]", run))
            yield run, (small if compact else font) if myanmar else (latin_small if compact else latin)

    def measure(label, compact=False):
        return sum(scratch.textlength(run, font=face) for run, face in runs(label, compact))

    def draw_text(at, label, fill, compact=False):
        x, y = at
        for run, face in runs(label, compact):
            draw.text((x, y + 30), run, fill=fill, font=face, anchor="ls")
            x += draw.textlength(run, font=face)

    def wrap(label, width):
        lines = []
        for paragraph in label.splitlines():
            words = re.findall(r"\S+\s*", paragraph)
            current = ""
            for word in words:
                if measure((current + word).rstrip()) <= width:
                    current += word
                    continue
                if current.strip():
                    lines.append(current.rstrip())
                    current = ""
                if measure(word.rstrip()) <= width:
                    current = word
                    continue
                clusters = []
                for char in word:
                    if clusters and (unicodedata.category(char).startswith("M") or clusters[-1].endswith("\u1039")):
                        clusters[-1] += char
                    else:
                        clusters.append(char)
                for cluster in clusters:
                    if current and measure(current + cluster) > width:
                        lines.append(current.rstrip())
                        current = ""
                    current += cluster
            lines.append(current.rstrip())
        return lines

    decision_keys = {n["step_no"] for n in c.get("steps", []) if n.get("step_type") == "decision"} if kind == "sop" else set()
    lines = {}
    for key, value in labels.items():
        if key in decision_keys:
            question = text(next((n.get("decision") or n.get("action") for n in c["steps"] if n["step_no"] == key), ""))
            lines[key] = wrap(f"{key}. {question}", 210)
        else:
            lines[key] = wrap(value, 330)
    box_w = 380
    process_height = max((len(v) * 42 + 42 for k, v in lines.items() if k not in decision_keys), default=150)
    decision_height = max((len(v) * 34 + 110 for k, v in lines.items() if k in decision_keys), default=170)
    box_h = max(170, process_height, decision_height)
    gap_x, gap_y = 80, 100
    side_margin = 200 if kind == "sop" else 30
    width = math.ceil(side_margin * 2 + max(x for x, y in positions.values()) * (box_w + gap_x) + box_w)
    height = math.ceil((max(y for x, y in positions.values()) + 1) * (box_h + gap_y) + 150)
    if width * height > 32_000_000 or max(width, height) > 30000:
        raise ValueError("DIAGRAM_SIZE_LIMIT")
    image = Image.new("RGB", (width, height), "#f8fafc")
    draw = ImageDraw.Draw(image)
    draw_text((30, 4), text(c.get("title"))[:120], "#172554")
    if kind == "sop":
        def lane_name(node):
            role = str(node.get("role") or "Unassigned").strip()
            department = str(node.get("department") or "").strip()
            return f"{department} / {role}" if department and department.casefold() != role.casefold() else role
        lanes = list(dict.fromkeys(lane_name(n) for n in c["steps"]))
        for i, lane in enumerate(lanes):
            x0 = side_margin + i * (box_w + gap_x)
            draw.rectangle((x0 - 12, 125, x0 + box_w + 12, height - 30), fill="#ffffff", outline="#cbd5e1", width=2)
            for line_index, line in enumerate(wrap(lane, box_w - 40)[:2]):
                draw_text((x0 + 12, 50 + line_index * 28), line, "#172554", compact=True)
    coords = {key: (round(side_margin + x * (box_w + gap_x)), round(175 + y * (box_h + gap_y)) if kind == "sop" else round(110 + y * (box_h + gap_y))) for key, (x, y) in positions.items()}
    # Deterministic orthogonal routing with node obstacles (SOP only).
    # Each edge is routed on a 10px grid; bends and occupied corridors are penalized.
    if kind == "sop":
        import heapq
        grid = 10
        occupied = set()
        obstacles = []
        for key, (bx, by) in coords.items():
            obstacles.append((key, bx - 12, by - 12, bx + box_w + 12, by + box_h + 12))
        def blocked(point, exempt=()):
            px, py = point
            if px < 10 or py < 90 or px > width - 12 or py > height - 12:
                return True
            return any(key not in exempt and ax <= px <= bx and ay <= py <= by for key, ax, ay, bx, by in obstacles)
        def orthogonal_route(source, target, branch_index):
            sx, sy = coords[source]
            tx, ty = coords[target]
            if source in decision_keys:
                # Independent exit ports for each decision outcome.
                start = (sx + (box_w if branch_index == 0 else 0), sy + box_h // 2)
                escape = (start[0] + (30 if branch_index == 0 else -30), start[1])
            else:
                start = (sx + box_w // 2, sy + box_h)
                escape = (start[0], start[1] + 30)
            finish = (tx + box_w // 2, ty)
            approach = (finish[0], finish[1] - 30)
            def snap(p):
                return (round(p[0] / grid) * grid, round(p[1] / grid) * grid)
            origin, goal = snap(escape), snap(approach)
            queue = [(0, 0, origin, -1)]
            best = {(origin, -1): 0}
            parent = {}
            counter = 0
            found = None
            dirs = ((1,0),(-1,0),(0,1),(0,-1))
            while queue and counter < 150000:
                _, _, point, direction = heapq.heappop(queue)
                state = (point, direction)
                cost = best[state]
                if point == goal:
                    found = state
                    break
                for di, (dx,dy) in enumerate(dirs):
                    np = (point[0]+dx*grid, point[1]+dy*grid)
                    if blocked(np, (source,target)) and np != goal:
                        continue
                    # Do not traverse either endpoint's box except at the dedicated ports.
                    if any(key in (source,target) and ax <= np[0] <= bx and ay <= np[1] <= by for key,ax,ay,bx,by in obstacles):
                        continue
                    nc = cost + 1 + (9 if direction != -1 and direction != di else 0) + (6 if np in occupied else 0)
                    ns = (np,di)
                    if nc < best.get(ns, float("inf")):
                        best[ns]=nc;parent[ns]=state
                        counter+=1
                        h=(abs(np[0]-goal[0])+abs(np[1]-goal[1]))//grid
                        heapq.heappush(queue,(nc+h,counter,np,di))
            if found is None:
                raise ValueError("SOP_ORTHOGONAL_ROUTE_NOT_FOUND")
            points=[]
            state=found
            while state != (origin,-1):
                points.append(state[0]);state=parent[state]
            points.append(origin);points.reverse()
            for pt in points: occupied.add(pt)
            raw=[start,escape]+points+[approach,finish]
            simplified=[]
            for pt in raw:
                if simplified and pt == simplified[-1]:
                    continue
                simplified.append(pt)
                while len(simplified)>2:
                    a,b,c=simplified[-3:]
                    if (a[0]==b[0]==c[0]) or (a[1]==b[1]==c[1]):
                        simplified.pop(-2)
                    else:break
            return simplified
        outgoing = {}
        for source,target,condition in edges:
            branch_index = outgoing.get(source,0)
            outgoing[source]=branch_index+1
            route=orthogonal_route(source,target,branch_index)
            draw.line(route,fill="#64748b",width=3,joint="curve")
            end=route[-1]
            draw.polygon([end,(end[0]-7,end[1]-12),(end[0]+7,end[1]-12)],fill="#64748b")
            if condition:
                # Label each branch beside its own exit corridor with an opaque,
                # bounded background so it never overlaps the connector textually.
                sx, sy = coords[source]
                label_lines = wrap(condition, 145)[:3]
                label_width = max((measure(line, compact=True) for line in label_lines), default=40)
                if branch_index == 0:
                    lx = min(width - label_width - 24, sx + box_w + 12)
                    ly = max(100, sy + box_h // 2 - len(label_lines) * 27 - 22)
                else:
                    lx = max(12, sx - label_width - 24)
                    ly = min(height - len(label_lines) * 27 - 46, sy + box_h // 2 + 12)
                draw.rounded_rectangle((lx - 6, ly + 4, lx + label_width + 6, ly + len(label_lines) * 27 + 32), radius=7, fill="#ffffff", outline="#cbd5e1", width=1)
                for li, line in enumerate(label_lines):
                    draw_text((lx, ly + li * 27), line, "#334155", compact=True)
    else:
        for source,target,condition in edges:
            x1,y1=coords[source];x2,y2=coords[target]
            start=(x1+box_w//2,y1+box_h)
            end=(x2+box_w//2,y2)
            middle=(start[1]+end[1])//2
            draw.line([start,(start[0],middle),(end[0],middle),end],fill="#64748b",width=3)
            draw.polygon([end,(end[0]-7,end[1]-12),(end[0]+7,end[1]-12)],fill="#64748b")
    for key, (x, y) in coords.items():
        is_event = kind == "sop" and key in ("START", "END")
        if is_event:
            draw.ellipse((x, y, x + box_w, y + box_h), fill="#ecfdf5" if key == "START" else "#fef2f2", outline="#059669" if key == "START" else "#dc2626", width=4)
        elif kind == "sop" and key in decision_keys:
            cx, cy = x + box_w // 2, y + box_h // 2
            draw.polygon([(cx, y), (x + box_w, cy), (cx, y + box_h), (x, cy)], fill="#fff7ed", outline="#d97706", width=3)
        else:
            step = next((n for n in c.get("steps", []) if n.get("step_no") == key), {})
            fill = "#eff6ff" if step.get("step_type") == "approval" else "#ffffff"
            draw.rounded_rectangle((x, y, x + box_w, y + box_h), radius=16, fill=fill, outline="#7c3aed", width=3)
        if is_event:
            line = lines[key][0]
            tw = measure(line, compact=True)
            draw_text((x + (box_w - tw) / 2, y + box_h / 2 - 26), line, "#064e3b" if key == "START" else "#7f1d1d", compact=True)
        elif kind == "sop" and key in decision_keys:
            visible = lines[key]
            line_height = 31
            top = y + (box_h - len(visible) * line_height) // 2 - 11
            for index, line in enumerate(visible):
                tw = measure(line, compact=True)
                draw_text((x + max(20, (box_w - tw) / 2), top + index * line_height), line, "#172554", compact=True)
        else:
            for index, line in enumerate(lines[key]):
                draw_text((x + 22, y + 12 + index * 42), line, "#172554")
    image.save(png_path)
    book = Workbook()
    sheet = book.active
    sheet.title = "Organization" if kind == "org_chart" else "SOP Steps"
    for row in [headers] + rows:
        sheet.append([text(value) for value in row])
    for row in sheet:
        for cell in row:
            cell.data_type = "s"  # User-supplied formula strings remain literal text.
            cell.font = Font(name="Noto Sans Myanmar", size=11, bold=cell.row == 1)
            cell.alignment = Alignment(vertical="top", wrap_text=True)
            if cell.row == 1:
                cell.fill = PatternFill("solid", fgColor="EDE9FE")
        sheet.row_dimensions[row[0].row].height = 70
    for column in sheet.columns:
        sheet.column_dimensions[column[0].column_letter].width = 32
    sheet.freeze_panes = "A2"
    sheet.auto_filter.ref = sheet.dimensions
    meta = book.create_sheet("Read me")
    for row in [["Title", text(c.get("title"))], ["Review required", str(c.get("review_required", True))], ["Editing", "Edit the data sheet. PNG is a snapshot and does not update automatically."], ["Assumptions", "\n".join(map(text, c.get("assumptions", [])))]]:
        meta.append(row)
    for row in meta:
        for cell in row:
            cell.data_type = "s"
    meta.column_dimensions["B"].width = 100
    preview = book.create_sheet("Diagram preview")
    embedded = SheetImage(str(png_path))
    scale = min(1, 1600 / width)
    embedded.width, embedded.height = width * scale, height * scale
    preview.add_image(embedded, "A1")
    book.save(xlsx_path)


if __name__ == "__main__":
    source = Path(sys.argv[1])
    if source.stat().st_size > 500_000:
        raise ValueError("INPUT_SIZE_LIMIT")
    render(json.loads(source.read_text()), sys.argv[2], sys.argv[3])
