#!/usr/bin/env python3
"""
Extractor oficial de Mallas Curriculares de Pregrado — Universidad de Lima.
Consulta ulima.edu.pe, descarga el Plan de Estudios PDF vigente de cada carrera
activa, extrae asignaturas, créditos, ciclos y prerrequisitos usando
coordenadas exactas CTM (cm @ tm) y agrupación por fila ancla, y genera:
  - frontend/public/data/mallas/<id>.json
  - frontend/public/data/mallas/index.json
"""

from __future__ import annotations

import json
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path
from typing import Any

from pypdf import PdfReader

ROOT_DIR = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT_DIR / "frontend" / "public" / "data" / "mallas"
CACHE_DIR = ROOT_DIR / ".cache_mallas_pdfs"

UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

SKIP_SLUGS = {"estudios-generales", "circulos-de-estudio"}

SLUG_TO_ID = {
    "administracion": "administracion",
    "arquitectura": "arquitectura",
    "comunicacion": "comunicacion",
    "contabilidad-y-finanzas": "contabilidad",
    "derecho": "derecho",
    "economia": "economia",
    "ingenieria-ambiental": "ambiental",
    "ingenieria-civil": "civil",
    "ingenieria-de-sistemas": "sistemas",
    "ingenieria-industrial": "industrial",
    "ingenieria-mecatronica": "mecatronica",
    "marketing": "marketing",
    "negocios-internacionales": "negocios-internacionales",
    "psicologia": "psicologia",
}

LOWERCASE_WORDS = {
    "de", "del", "la", "las", "el", "los", "y", "e", "en", "a", "al",
    "para", "por", "con", "sin", "o", "u", "su", "sus", "sobre", "ante",
    "hacia", "the", "of", "and", "in", "for", "to",
}

KEEP_UPPER = {
    "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII",
    "ERP", "BIM", "SIG", "TI", "IA", "UX", "UI", "ESG", "NIIF", "NIC",
    "CAD", "CAM", "CAE", "PLC", "CNC", "SAP", "SEO", "SEM", "CRM", "B2B", "B2C",
    "SQL", "API", "AI", "ML", "GIS", "ISO", "PMI", "KPI", "PR", "TV", "3D", "2D",
    "TIC", "TICS", "RRHH", "PYMES", "MYPES", "ONG", "ONU", "OMC", "TLC", "EEGG",
    "KPI", "K.P.I.", "H.R.", "I.T.",
}

SPECIAL_CASE = {
    "devops": "DevOps",
    "iot": "IoT",
    "e-commerce": "E-Commerce",
    "e-business": "E-Business",
}

CYCLE_WORDS: dict[str, int] = {
    "i": 1, "1": 1, "1ro": 1, "primer": 1, "primero": 1,
    "ii": 2, "2": 2, "2do": 2, "segundo": 2,
    "iii": 3, "3": 3, "3ro": 3, "tercer": 3, "tercero": 3,
    "iv": 4, "4": 4, "4to": 4, "cuarto": 4,
    "v": 5, "5": 5, "5to": 5, "quinto": 5,
    "vi": 6, "6": 6, "6to": 6, "sexto": 6,
    "vii": 7, "7": 7, "7mo": 7, "setimo": 7, "septimo": 7,
    "viii": 8, "8": 8, "8vo": 8, "octavo": 8,
    "ix": 9, "9": 9, "9no": 9, "noveno": 9,
    "x": 10, "10": 10, "10mo": 10, "decimo": 10,
    "xi": 11, "11": 11, "undecimo": 11, "decimo primer": 11, "decimo primero": 11, "decimoprimer": 11,
    "xii": 12, "12": 12, "duodecimo": 12, "decimo segundo": 12, "decimosegundo": 12,
}


def fetch_bytes(url: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return resp.read()


def fetch_text(url: str) -> str:
    return fetch_bytes(url).decode("utf-8", errors="replace")


def normalize_key(text: str) -> str:
    t = unicodedata.normalize("NFD", text.lower())
    t = "".join(ch for ch in t if unicodedata.category(ch) != "Mn")
    t = re.sub(r"[^a-z0-9\s]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def format_course_name(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw.replace("\xa0", " ")).strip()
    cleaned = re.sub(r"\bHIRTORIA\b", "HISTORIA", cleaned, flags=re.I)
    cleaned = re.sub(r"\s+/", " /", cleaned)
    cleaned = re.sub(r"/\s+", "/ ", cleaned)
    cleaned = re.sub(r"\s+\)", ")", cleaned)
    cleaned = re.sub(r"\(\s+", "(", cleaned)
    cleaned = cleaned.rstrip("*").strip()
    if not cleaned:
        return ""

    letters = [c for c in cleaned if c.isalpha()]
    upper_ratio = sum(1 for c in letters if c.isupper()) / max(1, len(letters))
    if upper_ratio < 0.72:
        # Limpiar preposiciones en mayúscula rara tipo "Fundamentos De Programación"
        return re.sub(r"\s+", " ", cleaned).strip()

    tokens = cleaned.split(" ")
    out: list[str] = []
    for i, tok in enumerate(tokens):
        if tok in ("/", "-", "–"):
            out.append(tok)
            continue
        m = re.match(r"^([(\"'¿¡]*)(.+?)([)\"',.:;?!*]*)$", tok)
        if not m:
            out.append(tok)
            continue
        lead, core, trail = m.groups()
        low = core.lower()
        up = core.upper()
        if low in SPECIAL_CASE:
            fmt = SPECIAL_CASE[low]
        elif up in KEEP_UPPER:
            fmt = up
        elif i > 0 and low in LOWERCASE_WORDS and not lead.startswith("("):
            fmt = low
        else:
            fmt = low[:1].upper() + low[1:]
        out.append(f"{lead}{fmt}{trail}")
    return " ".join(out)


def discover_careers() -> list[dict[str, str]]:
    seed_html = fetch_text("https://www.ulima.edu.pe/pregrado/ingenieria-de-sistemas")
    slugs = sorted(set(re.findall(r'href="/pregrado/([a-z0-9-]+)"', seed_html)))

    careers: list[dict[str, str]] = []
    for slug in slugs:
        if slug in SKIP_SLUGS:
            continue
        page_url = f"https://www.ulima.edu.pe/pregrado/{slug}"
        html = fetch_text(page_url)

        title_m = re.search(r"<title>(.*?)</title>", html, re.S | re.I)
        raw_title = re.sub(r"\s+", " ", title_m.group(1)).strip() if title_m else slug
        name = raw_title.split("|")[0].strip()

        candidates: list[tuple[int, str, str]] = []
        for href, label_html in re.findall(r'<a[^>]+href="([^"]+\.pdf)"[^>]*>(.*?)</a>', html, re.S | re.I):
            label = re.sub(r"<[^>]+>", " ", label_html)
            label = re.sub(r"\s+", " ", label).strip()
            low_lbl = label.lower()
            low_href = href.lower()
            combined = f"{low_lbl} {low_href}"

            if "plan" not in combined:
                continue
            if any(
                bad in combined
                for bad in [
                    "equivalencia", "norma", "diploma", "certific",
                    "doble", "titulaci", "plantilla", "malla", "transitori",
                ]
            ):
                continue

            full_url = urllib.parse.urljoin("https://www.ulima.edu.pe", href.strip())
            score = 0
            ym = re.search(r"(202\d)(?:[-_](\d))?", label) or re.search(r"(202\d)(?:[-_](\d))?", href)
            if ym:
                score += int(ym.group(1)) * 10 + (int(ym.group(2)) if ym.group(2) else 0)
            else:
                score += 20255
            if "plan de estudio" in low_lbl:
                score += 50000
            candidates.append((score, label, full_url))

        if not candidates:
            print(f"[WARN] No se encontró PDF de Plan de Estudios para {slug}", file=sys.stderr)
            continue

        candidates.sort(key=lambda x: x[0], reverse=True)
        _, best_label, best_url = candidates[0]
        cid = SLUG_TO_ID.get(slug, slug)
        careers.append({
            "id": cid,
            "slug": slug,
            "name": name,
            "source": page_url,
            "pdf_url": best_url,
            "pdf_label": best_label,
        })

    return careers


def extract_page_rows(page: Any) -> list[tuple[float, list[tuple[float, str]]]]:
    items: list[tuple[float, float, str]] = []

    def visitor(text: str, cm: Any, tm: Any, font_dict: Any, font_size: Any) -> None:
        if not text:
            return
        t = text.replace("\xa0", " ")
        if not t.strip():
            return
        x = float(cm[0]) * float(tm[4]) + float(cm[2]) * float(tm[5]) + float(cm[4])
        y = float(cm[1]) * float(tm[4]) + float(cm[3]) * float(tm[5]) + float(cm[5])
        items.append((y, x, t))

    page.extract_text(visitor_text=visitor)
    if not items:
        return []

    items.sort(key=lambda it: (-it[0], it[1]))

    rows: list[tuple[float, list[tuple[float, str]]]] = []
    for y, x, t in items:
        if rows and abs(rows[-1][0] - y) <= 2.8:
            rows[-1][1].append((x, t))
        else:
            rows.append((y, [(x, t)]))

    for _, cells in rows:
        cells.sort(key=lambda c: c[0])
    return rows


def join_cell_frags(frags: list[tuple[float, str]], compact_digits: bool = False) -> str:
    if not frags:
        return ""
    if compact_digits:
        return re.sub(r"\s+", "", "".join(t for _, t in frags))

    out = frags[0][1]
    prev_x = frags[0][0]
    prev_text = frags[0][1]
    for x, txt in frags[1:]:
        if out.endswith(" ") or txt.startswith(" "):
            out += txt
        else:
            prev_s = prev_text.strip()
            curr_s = txt.strip()
            # Estimar fin del fragmento anterior
            est_end = prev_x + len(prev_text) * 4.25
            gap = x - est_end
            # Evitar partir iniciales o sufijos cortos ("D"+"ibujo", "d"+"e", "Cálculo I"+"I", "M"+"atemática")
            if len(prev_s) == 1 and (x - prev_x) <= 9.5:
                out += txt
            elif gap <= 2.5 and (len(curr_s) <= 2 or len(prev_s) <= 2):
                out += txt
            elif gap <= 1.6:
                out += txt
            else:
                out += " " + txt
        prev_x = x
        prev_text = txt
    return re.sub(r"\s+", " ", out).strip()


def merge_header_tokens(frags: list[tuple[float, str]]) -> list[tuple[float, str]]:
    if not frags:
        return []
    merged: list[tuple[float, str]] = []
    cur_x, cur_txt = frags[0]
    last_x = cur_x
    for x, txt in frags[1:]:
        if x - last_x <= 18.0 and (len(txt.strip()) <= 3 or len(cur_txt.strip()) <= 3):
            cur_txt += txt
            last_x = x
        else:
            merged.append((cur_x, re.sub(r"\s+", " ", cur_txt).strip()))
            cur_x, cur_txt = x, txt
            last_x = x
    merged.append((cur_x, re.sub(r"\s+", " ", cur_txt).strip()))
    return merged


def parse_table_block(
    table_rows: list[tuple[float, list[tuple[float, str]]]],
    col_bounds: dict[str, float],
    mode: str,
    cycle: int,
    career_id: str,
    elective_slots_by_cycle: dict[int, int],
    synthetic_counter: list[int],
) -> list[dict[str, Any]]:
    parsed_lines: list[dict[str, Any]] = []
    cod_start = col_bounds.get("cod_start", 0.0)

    for y, frags in table_rows:
        pre_cod_f, cod_f, asig_f, ta_f, cred_f, rest_f = [], [], [], [], [], []
        for fx, ft in frags:
            if fx < cod_start:
                pre_cod_f.append((fx, ft))
            elif fx < col_bounds["asig"]:
                cod_f.append((fx, ft))
            elif fx < col_bounds["ta"]:
                asig_f.append((fx, ft))
            elif fx < col_bounds["cred"]:
                ta_f.append((fx, ft))
            elif fx < col_bounds["after_cred"]:
                cred_f.append((fx, ft))
            else:
                rest_f.append((fx, ft))

        pre_cod_str = join_cell_frags(pre_cod_f, compact_digits=True)
        cod_str = join_cell_frags(cod_f, compact_digits=True)
        asig_str = join_cell_frags(asig_f)
        ta_str = join_cell_frags(ta_f).strip()
        cred_str = join_cell_frags(cred_f).strip()

        req_f: list[tuple[float, str]] = []
        extra_tail_req = ""

        combined_mid = f"{ta_str} {cred_str}".strip()
        m_packed = re.match(
            r"^([OE]{1,2})\s+(\d{1,2})\s+\d+\s+\d+\s+\d+\s+(?:P|V|S|D|SP|PRESENCIAL|SEMIPRESENCIAL|VIRTUAL)\s*(.*)$",
            combined_mid,
            re.I,
        )
        if m_packed:
            ta_str = m_packed.group(1).upper()
            cred_str = m_packed.group(2)
            extra_tail_req = m_packed.group(3).strip()

        # Extraer TA y CRED de forma robusta (soporta "E P", columnas intercambiadas "3 E" en Ambiental, etc.)
        combined_tc = f"{ta_str} {cred_str}".strip()
        m_ta = re.search(r"\b(EE|E|O)\b", combined_tc, re.I)
        row_ta = m_ta.group(1).upper() if m_ta else ""
        m_cred = re.search(r"\b(\d{1,2})\b", combined_tc)
        row_cred = int(m_cred.group(1)) if m_cred else 0

        for fx, ft in rest_f:
            up = ft.strip().upper()
            if fx < col_bounds["req"]:
                continue
            # Solo omitir abreviaturas de MOD si están en la franja de MOD (no letras dentro de Requisito)
            if fx < col_bounds["req"] + 10.0 and up in ("P", "V", "S", "D", "SP"):
                continue
            if up in ("PRESENCIAL", "SEMIPRESENCIAL", "VIRTUAL", "DISTANCIA"):
                continue
            req_f.append((fx, ft))

        req_str = join_cell_frags(req_f)
        if extra_tail_req:
            req_str = f"{extra_tail_req} {req_str}".strip()
        if re.match(r"^[-–—\s]+$", req_str):
            req_str = ""

        # Placeholder "ELECTIVO  E  3" en un ciclo (sin código)
        if (
            mode == "cycle"
            and not cod_str
            and normalize_key(asig_str).startswith("electiv")
            and (row_ta.startswith("E") or row_cred > 0)
        ):
            elective_slots_by_cycle[cycle] += 1
            parsed_lines.append({"y": y, "kind": "placeholder"})
            continue

        # Fila con código numérico real
        has_numeric_code = bool(re.match(r"^\d{4,6}$", cod_str))
        # Fila de curso oficial sin código asignado aún en el PDF (ej. Ingeniería Ambiental 2025-1)
        has_codeless_course = (
            not cod_str
            and bool(asig_str)
            and len(normalize_key(asig_str)) >= 4
            and not normalize_key(asig_str).startswith("electiv")
            and not normalize_key(asig_str).startswith("total")
            and row_ta in ("O", "E", "EE")
            and row_cred > 0
        )

        if has_numeric_code or has_codeless_course:
            if has_numeric_code:
                final_code = cod_str
            else:
                synthetic_counter[0] += 1
                prefix = career_id[:3].upper()
                final_code = f"{prefix}-{cycle or 9}{synthetic_counter[0]:02d}"

            # Ciclo explícito si la tabla tiene columna izquierda "Nivel DUSAR" (ej. Ing. Industrial electivos)
            row_cycle = cycle
            if mode == "electives" and re.match(r"^\d{1,2}$", pre_cod_str):
                val_c = int(pre_cod_str)
                if 1 <= val_c <= 14:
                    row_cycle = val_c

            ctype = "E" if (mode == "electives" or row_ta.startswith("E")) else "O"
            parsed_lines.append({
                "y": y,
                "kind": "anchor",
                "code": final_code,
                "name_parts": [(y, asig_str)] if asig_str else [],
                "req_parts": [(y, req_str)] if req_str else [],
                "credits": row_cred,
                "type": ctype,
                "ta_seen": bool(row_ta),
                "cycle": row_cycle,
            })
        else:
            norm_a = normalize_key(asig_str)
            if (
                norm_a.startswith("nota")
                or norm_a.startswith("para elegir")
                or norm_a.startswith("las asignaturas")
                or norm_a.startswith("el alumno")
            ):
                continue
            if asig_str or req_str or row_cred > 0 or row_ta:
                parsed_lines.append({
                    "y": y,
                    "kind": "cont",
                    "asig": asig_str,
                    "req": req_str,
                    "ta": row_ta,
                    "cred": row_cred,
                })

    anchors = [ln for ln in parsed_lines if ln["kind"] in ("anchor", "placeholder")]
    if not anchors:
        return []

    # Asignar líneas de continuación (incluyendo TA/CRED centrados en otra línea Y) al ancla más cercana
    for ln in parsed_lines:
        if ln["kind"] != "cont":
            continue
        nearest = min(anchors, key=lambda a: abs(a["y"] - ln["y"]))
        if nearest["kind"] == "anchor" and abs(nearest["y"] - ln["y"]) <= 26.0:
            if ln["asig"]:
                nearest["name_parts"].append((ln["y"], ln["asig"]))
            if ln["req"]:
                nearest["req_parts"].append((ln["y"], ln["req"]))
            if ln["cred"] > 0 and nearest["credits"] == 0:
                nearest["credits"] = ln["cred"]
            if ln["ta"] and not nearest["ta_seen"]:
                nearest["ta_seen"] = True
                if ln["ta"].startswith("E") or mode == "electives":
                    nearest["type"] = "E"
                else:
                    nearest["type"] = "O"

    courses: list[dict[str, Any]] = []
    for a in anchors:
        if a["kind"] != "anchor":
            continue
        a["name_parts"].sort(key=lambda p: -p[0])
        a["req_parts"].sort(key=lambda p: -p[0])
        name = format_course_name(" ".join(t for _, t in a["name_parts"]))
        req_text = re.sub(r"\s+", " ", " ".join(t for _, t in a["req_parts"])).strip()
        if a["code"] and name and a["credits"] > 0:
            courses.append({
                "code": a["code"],
                "name": name,
                "cycle": a["cycle"],
                "credits": a["credits"],
                "type": a["type"],
                "req_text": req_text,
            })

    return courses


def parse_plan_pdf(pdf_path: Path, career_id: str) -> dict[str, Any]:
    reader = PdfReader(str(pdf_path))

    plan_label: str | None = None
    total_credits_summary: int | None = None
    elective_credits_summary: int | None = None

    current_mode: str = "unknown"
    current_cycle: int = 0
    in_table = False
    current_table_rows: list[tuple[float, list[tuple[float, str]]]] = []

    col_bounds: dict[str, float] = {
        "cod_start": 0.0,
        "asig": 95.0,
        "ta": 345.0,
        "cred": 375.0,
        "after_cred": 412.0,
        "req": 555.0,
    }

    raw_courses: list[dict[str, Any]] = []
    elective_slots_by_cycle: dict[int, int] = defaultdict(int)
    synthetic_counter = [0]

    def flush_table() -> None:
        nonlocal current_table_rows, in_table
        if current_table_rows:
            extracted = parse_table_block(
                current_table_rows,
                col_bounds,
                current_mode,
                current_cycle,
                career_id,
                elective_slots_by_cycle,
                synthetic_counter,
            )
            raw_courses.extend(extracted)
            current_table_rows = []
        in_table = False

    for page in reader.pages:
        rows = extract_page_rows(page)
        for y, frags in rows:
            full_line = join_cell_frags(frags)
            norm_line = normalize_key(full_line)

            if not plan_label:
                compact_line = re.sub(r"\s+", "", full_line)
                pm = re.search(r"Plandeestudios?(20\d\d(?:-\d)?)", compact_line, re.I)
                if pm:
                    plan_label = f"Plan de Estudios {pm.group(1)}"

            if "resumen de creditos" in norm_line or "cuadro resumen" in norm_line:
                flush_table()
                current_mode = "summary"
                continue

            if current_mode == "summary":
                m_tot = re.search(r"total\s+(?:de\s+)?cr[eé]ditos.*?(\d{2,3})", full_line, re.I)
                if m_tot:
                    val = int(m_tot.group(1))
                    if 150 <= val <= 320:
                        total_credits_summary = val
                m_el = re.search(r"(?:asignaturas\s+)?electiv[ao]s.*?(\d{1,3})", full_line, re.I)
                if m_el:
                    val = int(m_el.group(1))
                    if 3 <= val <= 120:
                        elective_credits_summary = val
                if not re.match(r"^(?:asignaturas|cursos)?\s*electiv", norm_line):
                    continue

            m_lvl = re.match(r"^(?:nivel|ciclo)\s+(\d{1,2})\b", norm_line)
            if m_lvl:
                lvl = int(m_lvl.group(1))
                if 1 <= lvl <= 14:
                    flush_table()
                    current_mode = "cycle"
                    current_cycle = lvl
                    continue

            if (
                re.match(r"^(?:asignaturas|cursos)\s+electiv", norm_line)
                or norm_line in ("electivos", "electivas")
                or "electivos de especialidad" in norm_line
                or "asignaturas electivas" in norm_line
                or "cursos electivos" in norm_line
            ):
                flush_table()
                current_mode = "electives"
                current_cycle = 0
                continue

            merged_hdr = merge_header_tokens(frags)
            hdr_norm = normalize_key(" ".join(t for _, t in merged_hdr))
            if (
                ("cod" in hdr_norm or "codigo" in hdr_norm)
                and "asignatura" in hdr_norm
                and "cred" in hdr_norm
            ):
                flush_table()
                in_table = True
                x_cod = x_asig = x_ta = x_cred = x_mod = x_req = x_after_cred = None
                has_left_nivel = "nivel" in hdr_norm or "dusar" in hdr_norm
                for fx, ft in merged_hdr:
                    fk = normalize_key(ft)
                    if fk in ("cod", "codigo") and x_cod is None:
                        x_cod = fx
                    elif "asignatura" in fk and x_asig is None:
                        x_asig = fx
                    elif fk in ("ta", "car", "caracter", "tipo") and x_asig is not None and fx > x_asig and x_ta is None:
                        x_ta = fx
                    elif fk.startswith("cred") and x_cred is None:
                        x_cred = fx
                    elif fk in ("mod", "modalidad") and x_mod is None:
                        x_mod = fx
                    elif "requisito" in fk and x_req is None:
                        x_req = fx
                    elif any(k in fk for k in ("nat", "hora", "teo")) and x_cred is not None and fx > x_cred and x_after_cred is None:
                        x_after_cred = fx

                if x_cod is not None:
                    # Si COD está desplazado a la derecha (ej. columna izquierda "Nivel DUSAR" en Industrial),
                    # capturar lo que está a la izquierda como pre_cod_f
                    col_bounds["cod_start"] = (x_cod - 14.0) if (has_left_nivel or x_cod >= 88.0) else 0.0
                    col_bounds["asig"] = x_cod + 31.0
                if x_ta is not None:
                    col_bounds["ta"] = x_ta - 12.0
                if x_cred is not None:
                    col_bounds["cred"] = x_cred - 10.0
                    if x_ta is None:
                        col_bounds["ta"] = x_cred - 34.0
                if x_after_cred is not None:
                    col_bounds["after_cred"] = x_after_cred - 14.0
                elif x_cred is not None:
                    col_bounds["after_cred"] = x_cred + 30.0

                if x_mod is not None and (x_cred is None or x_mod > x_cred):
                    # MOD está a la derecha de CRED (formato estándar)
                    col_bounds["req"] = x_mod + 14.0
                elif x_req is not None:
                    # MOD estaba antes de CRED (ej. Marketing: TA | MOD | CRED | Horas | Requisito)
                    col_bounds["req"] = x_req - 95.0
                continue

            if "total de creditos" in norm_line or norm_line.startswith("total "):
                flush_table()
                continue
            if norm_line in ("teo pra tot", "teo pra", "horas", "horas teo pra tot", "dusar"):
                continue

            if in_table:
                current_table_rows.append((y, frags))

        flush_table()
        if current_mode == "electives":
            in_table = True

    flush_table()

    deduped: list[dict[str, Any]] = []
    seen_codes: set[str] = set()
    for c in raw_courses:
        if c["code"] in seen_codes:
            continue
        seen_codes.add(c["code"])
        deduped.append(c)

    return {
        "plan": plan_label or "Plan de Estudios Vigente",
        "courses": deduped,
        "total_credits_summary": total_credits_summary,
        "elective_credits_summary": elective_credits_summary,
        "elective_slots_by_cycle": dict(elective_slots_by_cycle),
    }


def resolve_prereqs_and_cycles(
    courses: list[dict[str, Any]],
    elective_slots_by_cycle: dict[int, int],
) -> tuple[list[dict[str, Any]], list[str]]:
    name_to_code: dict[str, str] = {}
    code_to_course: dict[str, dict[str, Any]] = {}
    for c in courses:
        code_to_course[c["code"]] = c
        full_norm = normalize_key(c["name"])
        name_to_code[full_norm] = c["code"]
        if "/" in c["name"]:
            for part in c["name"].split("/"):
                pn = normalize_key(part)
                if len(pn) >= 4:
                    name_to_code.setdefault(pn, c["code"])
        no_paren = normalize_key(re.sub(r"\([^)]*\)", " ", c["name"]))
        if len(no_paren) >= 4:
            name_to_code.setdefault(no_paren, c["code"])

    sorted_names = sorted(name_to_code.items(), key=lambda kv: len(kv[0]), reverse=True)

    credits_by_cycle: dict[int, int] = defaultdict(int)
    for c in courses:
        if c["type"] == "O" and c["cycle"] > 0:
            credits_by_cycle[c["cycle"]] += c["credits"]

    cumulative_up_to: dict[int, int] = {}
    running = 0
    max_cycle_all = max((c["cycle"] for c in courses if c["cycle"] > 0), default=10)
    for cyc in range(1, max_cycle_all + 1):
        running += credits_by_cycle.get(cyc, 0)
        running += elective_slots_by_cycle.get(cyc, 0) * 3
        cumulative_up_to[cyc] = running

    first_elective_cycle = min(elective_slots_by_cycle.keys(), default=6)
    unresolved: list[str] = []

    cycle_pat = "|".join(sorted(CYCLE_WORDS.keys(), key=len, reverse=True))
    culm_re = re.compile(
        rf"(?:culminad[oa]|aprobad[oa]|completad[oa]|hasta\s+el|ser\s+alumno\s+de(?:l)?|nivel)\s*(?:el\s+)?(?:nivel\s+|ciclo\s+)?({cycle_pat})\s*(?:ciclo|nivel)?",
        re.I,
    )

    for c in courses:
        req_text = c.get("req_text", "")
        prereqs: list[str] = []
        min_credits: int | None = None

        if req_text:
            norm_req = normalize_key(req_text)

            m_cred = re.search(r"(\d{2,3})\s*cred", norm_req)
            if m_cred:
                min_credits = int(m_cred.group(1))

            m_culm = culm_re.search(norm_req)
            if m_culm and min_credits is None:
                tok = m_culm.group(1).lower()
                cyc_num = CYCLE_WORDS.get(tok)
                if cyc_num and 1 <= cyc_num <= max_cycle_all:
                    # "Ser alumno de Noveno Nivel" equivale a haber culminado 8vo nivel
                    target_completed = cyc_num - 1 if "alumno de" in norm_req else cyc_num
                    min_credits = cumulative_up_to.get(max(1, target_completed))

            for explicit_code in re.findall(r"\b(\d{4,6})\b", req_text):
                if explicit_code in code_to_course and explicit_code != c["code"] and explicit_code not in prereqs:
                    prereqs.append(explicit_code)

            remaining = f" {norm_req} "
            remaining = culm_re.sub(" ", remaining)
            remaining = re.sub(r"\b\d{2,3}\s*creditos?(?:\s+aprobados?)?\b", " ", remaining)

            for nm, code in sorted_names:
                if code == c["code"] or len(nm) < 4:
                    continue
                pattern = f" {nm} "
                if pattern in remaining:
                    if code not in prereqs:
                        prereqs.append(code)
                    remaining = remaining.replace(pattern, " ")

            # Segundo intento tolerante (compactando espacios para typos del PDF como "Financierasy Actuariales")
            if not prereqs:
                rem_compact = remaining.replace(" ", "")
                for nm, code in sorted_names:
                    if code == c["code"] or len(nm) < 8:
                        continue
                    nm_compact = nm.replace(" ", "")
                    if nm_compact in rem_compact:
                        prereqs.append(code)
                        rem_compact = rem_compact.replace(nm_compact, "")

            leftover = re.sub(
                r"\b(y|o|e|haber|aprobado|aprobada|culminado|cursado|nivel|ciclo|creditos|credito|ninguno|sin|requisito|requisitos|estudios|generales|obligatorios|completado|de|del|la|el|en|con|los|las|hasta|curso|cursos|asignatura|asignaturas|tener|minimo|como|presencial|semipresencial|virtual|p|v|ser|alumno)\b",
                " ",
                remaining,
            )
            leftover = re.sub(r"\s+", " ", leftover).strip()
            if len(leftover) >= 8 and not prereqs and min_credits is None:
                unresolved.append(f"{c['code']} ({c['name']}): {req_text}")

        c["prereqs"] = prereqs
        if min_credits is not None:
            c["minCredits"] = min_credits

    for c in courses:
        if c["type"] == "E" and c["cycle"] == 0:
            est_cycle = first_elective_cycle
            for pre in c["prereqs"]:
                pre_c = code_to_course.get(pre)
                if pre_c and pre_c["cycle"] > 0:
                    est_cycle = max(est_cycle, min(max_cycle_all, pre_c["cycle"] + 1))
            c["cycle"] = est_cycle

    final_courses: list[dict[str, Any]] = []
    for c in courses:
        item: dict[str, Any] = {
            "code": c["code"],
            "name": c["name"],
            "cycle": c["cycle"],
            "credits": c["credits"],
            "type": c["type"],
            "prereqs": c["prereqs"],
        }
        if "minCredits" in c and c["minCredits"]:
            item["minCredits"] = c["minCredits"]
        final_courses.append(item)

    return final_courses, unresolved


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    print("Consultando carreras de pregrado vigentes en ulima.edu.pe...")
    careers = discover_careers()
    print(f"Carreras detectadas: {len(careers)}\n")

    parsed_by_id: dict[str, dict[str, Any]] = {}
    for car in careers:
        cid = car["id"]
        pdf_path = CACHE_DIR / f"{cid}.pdf"
        if not pdf_path.exists():
            pdf_path.write_bytes(fetch_bytes(car["pdf_url"]))
        parsed_by_id[cid] = parse_plan_pdf(pdf_path, cid)

    # Derecho: su PDF oficial empieza en Nivel 3; Niveles 1 y 2 son el bloque EEGG oficial
    # de Humanidades/Derecho (verificado 1-a-1 contra malla_derecho_2026.pdf)
    if "derecho" in parsed_by_id and "comunicacion" in parsed_by_id:
        derecho_cycles = {c["cycle"] for c in parsed_by_id["derecho"]["courses"] if c["type"] == "O"}
        if 1 not in derecho_cycles and 2 not in derecho_cycles:
            eegg_humanidades = [
                dict(c) for c in parsed_by_id["comunicacion"]["courses"]
                if c["type"] == "O" and c["cycle"] in (1, 2)
            ]
            parsed_by_id["derecho"]["courses"] = eegg_humanidades + parsed_by_id["derecho"]["courses"]

    index_entries: list[dict[str, Any]] = []

    print(f"{'CARRERA':28s} | {'CICLOS':6s} | {'OBLIG':5s} | {'CR.OB':5s} | {'ELEC':4s} | {'TOTAL':5s} | {'PLAN'}")
    print("-" * 92)

    for car in sorted(careers, key=lambda x: unicodedata.normalize("NFD", x["name"].lower())):
        cid = car["id"]
        parsed = parsed_by_id[cid]
        final_courses, unresolved = resolve_prereqs_and_cycles(
            parsed["courses"], parsed["elective_slots_by_cycle"]
        )

        oblig = [c for c in final_courses if c["type"] == "O"]
        elec = [c for c in final_courses if c["type"] == "E"]
        oblig_credits = sum(c["credits"] for c in oblig)
        max_cycle = max((c["cycle"] for c in final_courses if c["cycle"] > 0), default=10)

        elec_slots_total = sum(parsed["elective_slots_by_cycle"].values()) * 3
        elective_req = (
            parsed["elective_credits_summary"]
            or (elec_slots_total if elec_slots_total > 0 else 21)
        )
        total_credits = parsed["total_credits_summary"] or (oblig_credits + elective_req)
        if parsed["total_credits_summary"] and parsed["total_credits_summary"] > oblig_credits:
            elective_req = parsed["total_credits_summary"] - oblig_credits

        out_file = f"{cid}.json"
        (OUT_DIR / out_file).write_text(
            json.dumps(final_courses, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )

        entry: dict[str, Any] = {
            "id": cid,
            "name": car["name"],
            "plan": parsed["plan"],
            "maxCycle": max_cycle,
            "totalCredits": total_credits,
            "electiveCreditsRequired": elective_req,
            "electiveSlotsByCycle": {
                str(k): v for k, v in sorted(parsed["elective_slots_by_cycle"].items())
            },
            "source": car["source"],
            "file": out_file,
        }
        index_entries.append(entry)

        print(
            f"{car['name']:28s} | {max_cycle:6d} | {len(oblig):5d} | {oblig_credits:5d} | "
            f"{len(elec):4d} | {total_credits:5d} | {parsed['plan']}"
        )
        if unresolved:
            for u in unresolved[:3]:
                print(f"    [req sin resolver] {u}")

    (OUT_DIR / "index.json").write_text(
        json.dumps(index_entries, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(f"\nOK: {len(index_entries)} carreras guardadas en {OUT_DIR}")


if __name__ == "__main__":
    main()
