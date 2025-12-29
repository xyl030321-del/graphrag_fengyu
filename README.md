GraphRAG Web – Legal Knowledge Assistant

工程合約 × 法務文件 × 知識圖譜輔助決策系統

⸻

專案簡介 (Project Overview)

本專案為一套結合 GraphRAG（Graph-based Retrieval-Augmented Generation） 與 大型語言模型（LLM） 的 Web 系統，
目標是協助 工程公司 / 法務人員 快速從大量 工程合約、法律文件 中：
	•	建立結構化的 法律知識圖譜
	•	查詢條款、責任關係與關鍵實體
	•	支援即時問答與決策輔助

系統特別適用於：
	•	工程合約審閱
	•	爭議事件初步法律分析
	•	工程管理人員的即時法律支援

⸻

專案架構說明 (Project Structure)

GRAPHGRAG_WEB1230/
│
├─ .venv/                  # Python 虛擬環境
│
├─ app/                    # 核心應用程式
│  ├─ main.py              # FastAPI 主程式入口
│  ├─ pdf_utils.py         # PDF 解析與文字處理工具
│  ├─ __init__.py
│
├─ projects/               # 各專案的知識圖譜資料
│  ├─ default/
│  ├─ FIDIC_case_01/       # FIDIC 合約案例
│  ├─ project_2026_A/
│  └─ 新光南東/
│
├─ ragtest/                # GraphRAG pipeline 資料夾
│  ├─ input/               # 原始文件（PDF / TXT）
│  ├─ output/              # GraphRAG 產出結果
│  ├─ cache/               # 向量 / embedding 快取
│  ├─ logs/                # 處理過程紀錄
│  ├─ prompts/             # LLM 提示詞（Prompt）
   ├─ settings.yaml           # GraphRAG 與模型設定
   ├─ .env                    # API Key / 環境變數

│
├─ static/                 # 前端靜態檔案 (CSS / JS)
├─ templates/              # HTML 模板 (Jinja2)
│
└─ README.md               # 本說明文件


⸻
系統流程說明 (System Workflow)

1️⃣ 文件上傳
→ 將工程合約或法律文件放入 ragtest/input/

2️⃣ GraphRAG 建立知識圖譜
→ 系統自動：
	•	切分文本（chunking）
	•	擷取 Entity / Relationship
	•	建立知識圖譜結構

3️⃣ Web 查詢與問答
→ 使用者透過 Web 介面輸入問題
→ 系統結合：
	•	知識圖譜檢索
	•	LLM 語意推理
→ 回傳具法律脈絡的答案

⸻
安裝與啟動方式 (Getting Started)

1️⃣ 建立虛擬環境並安裝套件

python -m venv .venv
source .venv/Scripts/activate   # Windows
pip install -r requirements.txt


⸻

2️⃣ 設定環境變數

在 .env 中填入：

OPENAI_API_KEY=your_api_key_here


⸻

3️⃣ 啟動 Web 伺服器

uvicorn app.main:app --reload

啟動後開啟瀏覽器：

👉 http://127.0.0.1:5951

⸻

GraphRAG 使用說明 (How to Use GraphRAG)

新增文件
	1.	將 PDF / TXT 放入：

ragtest/input/

	2.	執行 GraphRAG pipeline（依你目前設計的指令）

⸻

更新文件（多文件支援）
	•	系統支援多次上傳文件
	•	新文件會：
	•	重新切 chunk
	•	更新知識圖譜
	•	不覆蓋舊資料（依 project 分類）

⸻

適用情境 (Use Cases)
	•	工程爭議發生時，工程師可即時查詢責任條款
	•	法務人員快速定位相關合約段落
	•	管理階層進行風險初步評估
	•	作為法律顧問會議前的準備工具

⸻

未來可擴充方向 (Future Improvements)
	•	自動條款比對（FIDIC vs 專案合約）
	•	爭議情境模擬（Delay / Variation）
	•	法律推理鏈（Reasoning Chain）
	•	多語言支援（中 / 英）
	•	使用者權限與專案管理模組

⸻

作者與背景 (Author)

本系統由 工程 × 法律 × AI 跨領域背景之研究者開發，
專注於 工程合約管理與法律科技（LegalTech） 應用。
