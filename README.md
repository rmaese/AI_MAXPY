
# AI Cruiser Control Prototype

A simple GitHub-friendly prototype for your sound-routing study idea:

- the user drops sound sources onto a canvas
- the user connects sources by dragging from one node to another
- AI either takes over automatically **or** asks permission first
- the user edits the result afterward
- the app tracks basic authorship and editing metrics

## Stack

- Python 3.10+
- Python standard library HTTP server
- HTML/CSS/vanilla JavaScript canvas

## What it measures

This prototype logs:

- `user_pre_ai` nodes and edges
- `ai` nodes and edges
- `user_post_ai` nodes and edges
- AI edit ratio
- AI preservation ratio
- undos after AI
- time to first edit after AI

Sessions save to JSON in the `sessions/` folder.

## Run locally

```bash
python app.py
```

Then open:

```text
http://127.0.0.1:8000
```

## Interaction model

- **Add Source**: click the canvas to place the selected sound source
- **Move**: drag nodes around
- **Connect**: drag from one node to another to create a routing edge
- **Delete**: click a node or connection to remove it

## Project structure

```text
ai_cruiser_control_prototype/
├── app.py
├── requirements.txt
├── README.md
├── .gitignore
├── sessions/
├── static/
│   ├── app.js
│   └── styles.css
└── templates/
    └── index.html
```

## GitHub setup

Inside the project folder:

```bash
git init
git add .
git commit -m "Initial AI cruiser control prototype"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
```

## Notes

This version uses a lightweight rule-based AI completion so you can test the interaction pattern first.

Later upgrades could include:

- typed connection ports
- node labels the user can rename
- prompt randomization
- CSV export
- a real audio graph model
- network metrics for node and edge edits

# AI_MAXPY
 bf5ef91eb150af361add8050822f40ce691117a0
