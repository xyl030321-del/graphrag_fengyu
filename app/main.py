from pathlib import Path
from typing import List, Dict
import subprocess
import time

from fastapi import FastAPI, Request, UploadFile, File, Form
from fastapi.templating import Jinja2Templates
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse, JSONResponse

from app.pdf_utils import chunk_pdf_sentences

app = FastAPI()

templates = Jinja2Templates(directory="templates")
app.mount("/static", StaticFiles(directory="static"), name="static")

# ----------------------------
# Shared GraphRAG workspace (THIS IS STEP 4 BEHAVIOR)
# ----------------------------
RAGTEST_DIR = Path("ragtest")
GRAPH_RAG_INPUT_DIR = RAGTEST_DIR / "input"
GRAPH_RAG_INPUT_DIR.mkdir(parents=True, exist_ok=True)

# Default upload folder (your old behavior)
UPLOAD_DIR = Path("projects/default/input")
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

# Projects folder for UI only (still supported)
BASE_PROJECTS_DIR = Path("projects")
BASE_PROJECTS_DIR.mkdir(parents=True, exist_ok=True)

# In-memory QA history (server restarts will clear)
qa_history_default: List[dict] = []
qa_history_by_project: Dict[str, List[dict]] = {}


def list_projects() -> List[str]:
    BASE_PROJECTS_DIR.mkdir(parents=True, exist_ok=True)
    items = [p.name for p in BASE_PROJECTS_DIR.iterdir() if p.is_dir()]
    items.sort()
    return items


def ensure_project_dirs(project_id: str) -> Path:
    project_root = BASE_PROJECTS_DIR / project_id
    (project_root / "input").mkdir(parents=True, exist_ok=True)
    return project_root


def get_project_input_dir(project_id: str) -> Path:
    project_root = ensure_project_dirs(project_id)
    return project_root / "input"


def get_project_history(project_id: str) -> List[dict]:
    if project_id not in qa_history_by_project:
        qa_history_by_project[project_id] = []
    return qa_history_by_project[project_id]


def run_graphrag_query(question: str, mode: str) -> tuple[str, float]:
    """Run GraphRAG query via shared ragtest/ and return (answer, elapsed_seconds)."""
    if mode not in ("local", "global"):
        mode = "local"

    cmd = [
        "python", "-m", "graphrag", "query",
        "--root", ".",
        "--method", mode,
        "--query", question,
    ]

    start = time.perf_counter()
    try:
        result = subprocess.run(
            cmd,
            cwd=str(RAGTEST_DIR),
            text=True,
            capture_output=True,
            timeout=360,
        )
        elapsed = time.perf_counter() - start

        if result.returncode != 0:
            answer = "❌ 查詢失敗（非 0 回傳碼）：\n" + (result.stderr or result.stdout or "")[:400]
        else:
            answer = result.stdout or "(沒有輸出)"
    except subprocess.TimeoutExpired:
        elapsed = time.perf_counter() - start
        answer = "⏰ 查詢超過 90 秒仍未完成，已中止。"

    return answer, elapsed


def run_graphrag_index() -> str:
    """Run GraphRAG index via shared ragtest/."""
    cmd = ["python", "-m", "graphrag", "index", "--root", "."]
    try:
        subprocess.run(
            cmd,
            cwd=str(RAGTEST_DIR),
            capture_output=True,
            text=True,
            check=True,
        )
        return "知識圖譜建立完成 ✅"
    except subprocess.CalledProcessError as e:
        return "知識圖譜建立失敗 ❌：\n" + (e.stderr or e.stdout or "")[:400]


# ----------------------------
# Root
# ----------------------------
@app.get("/")
async def root():
    return RedirectResponse(url="/graphrag")


# ----------------------------
# /graphrag (shared ragtest — your stable working mode)
# ----------------------------
@app.get("/graphrag")
async def graphrag_home(request: Request):
    return templates.TemplateResponse(
        "graphrag.html",
        {"request": request, "title": "GraphRAG Web", "history": qa_history_default},
    )


@app.post("/graphrag/upload")
async def graphrag_upload(request: Request, files: List[UploadFile] = File(...)):
    saved_files: List[str] = []

    for file in files:
        dest = UPLOAD_DIR / file.filename
        contents = await file.read()
        with dest.open("wb") as f:
            f.write(contents)
        saved_files.append(file.filename)

        suffix = dest.suffix.lower()
        if suffix == ".pdf":
            chunk_pdf_sentences(dest, GRAPH_RAG_INPUT_DIR)
        elif suffix == ".txt":
            txt_target = GRAPH_RAG_INPUT_DIR / file.filename
            txt_target.write_text(dest.read_text(encoding="utf-8"), encoding="utf-8")

    message = f"已上傳 {len(saved_files)} 個檔案，PDF 已轉成多個 txt 檔案供 GraphRAG 使用。"

    return templates.TemplateResponse(
        "graphrag.html",
        {"request": request, "title": "GraphRAG Web", "message": message, "uploaded_files": saved_files, "history": qa_history_default},
    )


@app.post("/graphrag/build")
async def graphrag_build(request: Request):
    build_message = run_graphrag_index()
    return templates.TemplateResponse(
        "graphrag.html",
        {"request": request, "title": "GraphRAG Web", "build_message": build_message, "history": qa_history_default},
    )


@app.post("/graphrag/ask")
async def graphrag_ask(request: Request, question: str = Form(...), mode: str = Form("local")):
    q = question.strip()
    if not q:
        return templates.TemplateResponse(
            "graphrag.html",
            {"request": request, "title": "GraphRAG Web", "answer": "⚠️ 問題不可為空。", "history": qa_history_default},
        )

    answer, elapsed = run_graphrag_query(q, mode)

    qa_history_default.append({"question": q, "mode": mode, "answer": answer, "elapsed": elapsed})
    if len(qa_history_default) > 10:
        qa_history_default.pop(0)

    return templates.TemplateResponse(
        "graphrag.html",
        {"request": request, "title": "GraphRAG Web", "answer": answer, "question": q, "mode": mode, "elapsed": elapsed, "history": qa_history_default},
    )


# AJAX API (Step 4)
@app.post("/api/graphrag/ask")
async def api_graphrag_ask(question: str = Form(...), mode: str = Form("local")):
    q = question.strip()
    if not q:
        return JSONResponse({"ok": False, "error": "Question cannot be empty."}, status_code=400)

    answer, elapsed = run_graphrag_query(q, mode)

    qa_history_default.append({"question": q, "mode": mode, "answer": answer, "elapsed": elapsed})
    if len(qa_history_default) > 10:
        qa_history_default.pop(0)

    return JSONResponse({"ok": True, "item": {"question": q, "mode": mode, "answer": answer, "elapsed": elapsed}, "history": qa_history_default})


# ----------------------------
# Projects UI (still available, but uses the SAME shared ragtest/ for build/query)
# ----------------------------
@app.get("/projects")
async def projects_home(request: Request):
    projects = list_projects()
    return templates.TemplateResponse("projects.html", {"request": request, "title": "Projects", "projects": projects})


@app.post("/projects/create")
async def projects_create(request: Request, project_id: str = Form(...)):
    project_id = project_id.strip()
    safe = "".join(ch for ch in project_id if ch.isalnum() or ch in ("_", "-"))
    if not safe:
        projects = list_projects()
        return templates.TemplateResponse(
            "projects.html",
            {"request": request, "title": "Projects", "projects": projects, "message": "⚠️ 專案名稱不可為空，且僅能包含英文/數字/_/-"},
        )

    ensure_project_dirs(safe)
    return RedirectResponse(url=f"/projects/{safe}", status_code=303)


@app.get("/projects/{project_id}")
async def project_detail(request: Request, project_id: str):
    ensure_project_dirs(project_id)
    input_dir = get_project_input_dir(project_id)
    uploaded = sorted([p.name for p in input_dir.iterdir() if p.is_file()])
    history = get_project_history(project_id)

    return templates.TemplateResponse(
        "project_detail.html",
        {"request": request, "title": f"Project: {project_id}", "project_id": project_id, "uploaded_files": uploaded, "history": history},
    )


@app.post("/projects/{project_id}/upload")
async def project_upload(request: Request, project_id: str, files: List[UploadFile] = File(...)):
    ensure_project_dirs(project_id)
    input_dir = get_project_input_dir(project_id)

    saved_files: List[str] = []
    for file in files:
        dest = input_dir / file.filename
        contents = await file.read()
        with dest.open("wb") as f:
            f.write(contents)
        saved_files.append(file.filename)

        # IMPORTANT: still feed shared ragtest/input for GraphRAG
        suffix = dest.suffix.lower()
        if suffix == ".pdf":
            chunk_pdf_sentences(dest, GRAPH_RAG_INPUT_DIR)
        elif suffix == ".txt":
            txt_target = GRAPH_RAG_INPUT_DIR / file.filename
            txt_target.write_text(dest.read_text(encoding="utf-8"), encoding="utf-8")

    message = f"✅ [{project_id}] 已上傳 {len(saved_files)} 個檔案（GraphRAG 仍使用共用 ragtest）。"
    uploaded = sorted([p.name for p in input_dir.iterdir() if p.is_file()])
    history = get_project_history(project_id)

    return templates.TemplateResponse(
        "project_detail.html",
        {"request": request, "title": f"Project: {project_id}", "project_id": project_id, "message": message, "uploaded_files": uploaded, "history": history},
    )


@app.post("/projects/{project_id}/build")
async def project_build(request: Request, project_id: str):
    build_message = run_graphrag_index()
    uploaded = sorted([p.name for p in get_project_input_dir(project_id).iterdir() if p.is_file()])
    history = get_project_history(project_id)

    return templates.TemplateResponse(
        "project_detail.html",
        {"request": request, "title": f"Project: {project_id}", "project_id": project_id, "build_message": build_message, "uploaded_files": uploaded, "history": history},
    )


@app.post("/api/projects/{project_id}/ask")
async def api_project_ask(project_id: str, question: str = Form(...), mode: str = Form("local")):
    q = question.strip()
    if not q:
        return JSONResponse({"ok": False, "error": "Question cannot be empty."}, status_code=400)

    answer, elapsed = run_graphrag_query(q, mode)

    hist = get_project_history(project_id)
    hist.append({"question": q, "mode": mode, "answer": answer, "elapsed": elapsed})
    if len(hist) > 10:
        hist.pop(0)

    return JSONResponse({"ok": True, "item": {"question": q, "mode": mode, "answer": answer, "elapsed": elapsed}, "history": hist})
