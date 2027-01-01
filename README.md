<p align="center"><img src="frontend/public/logo.svg" width="92" alt=""></p>

<h1 align="center">DataGalaxy</h1>

<p align="center">A web app that draws tables with many columns as maps, with PCA, t-SNE and UMAP, and measures which map you can trust.</p>

<p align="center">
<a href="https://github.com/muhammadsaadjadoon/DataGalaxy/actions/workflows/ci.yml"><img src="https://github.com/muhammadsaadjadoon/DataGalaxy/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
<img src="https://img.shields.io/badge/Python-3.11%2B-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python">
<img src="https://img.shields.io/badge/FastAPI-Backend-009688?style=flat-square&logo=fastapi&logoColor=white" alt="FastAPI">
<img src="https://img.shields.io/badge/scikit--learn-ML-F7931E?style=flat-square&logo=scikitlearn&logoColor=white" alt="scikit-learn">
<img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=111" alt="React">
<img src="https://img.shields.io/badge/TypeScript-Web%20app-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript">
</p>

![DataGalaxy: many columns, one map](docs/screenshots/readme-feature.png)

A table with 784 columns cannot be seen. PCA, t-SNE and UMAP squeeze it onto a flat map, and each of them leaves something out. Most tools stop at the picture. DataGalaxy also measures how well the classes separate, which neighbours and distances are real, whether a method finds groups in pure noise, and which map suits your goal.

## What came out

Four real data sets. The number says how often the 15 nearest points guess the class of a point right, where every class counts the same:

| Data | Dimensions | Classes | PCA | t-SNE | UMAP | All dimensions | Blind guessing |
|---|---:|---:|---:|---:|---:|---:|---:|
| Digits | 64 | 10 | 64.7% | **98.2%** | 97.6% | 97.6% | 10% |
| Clothes | 784 | 10 | 52.5% | **77.5%** | 75.3% | 80.0% | 10% |
| Beans | 16 | 7 | 87.0% | **92.6%** | **92.6%** | 93.4% | 14% |
| Deposits | 58 | 2 | **68.2%** | 66.5% | 66.2% | 67.7% | 50% |

- **For digits and clothes, two straight directions are far too few.** PCA loses a third of the right guesses that t-SNE and UMAP keep.
- **t-SNE and UMAP are close.** t-SNE is clearly ahead on the clothes and by a hair on the digits. On the beans and the deposits, the difference could be luck.
- **For distances, PCA wins on all four.** Gaps between the islands of t-SNE and UMAP say little.
- **Islands need not be your classes.** On the deposits, UMAP shows the clearest islands of all (strength 0.82), but they have almost nothing to do with the customers who say yes (match 0.04). The classes overlap in all dimensions, so no map can divide them.
- **A high silhouette is no proof.** On digits, clothes and beans, UMAP has the best silhouette of the maps, and it is clearly higher than in the real space, because the method packs islands tightly.

All results are in [docs/REPORT.md](docs/REPORT.md).

## Start

You need Python 3.11 or newer. The web part is already built, so Node.js is not needed.

**Windows:** double-click `start_windows.bat`.

**Any system:**

```bash
git clone https://github.com/muhammadsaadjadoon/DataGalaxy.git
cd DataGalaxy
python run.py
```

The first start installs the Python packages and takes a few minutes. Then the app opens at http://localhost:8000. You can look around as a guest. The first study takes up to a minute longer, because UMAP is compiled once.

In VS Code, open the folder and press `Ctrl+Shift+B`.

## Tour

### Sign in

![See many dimensions on one map](docs/screenshots/readme-signin.png)

**See many dimensions on one map, and know how far to trust it.** Or continue as a guest.

### Home

![Many columns, one map](docs/screenshots/readme-home.png)

**PCA, t-SNE and UMAP squeeze a wide table onto a flat map.** DataGalaxy draws all three and measures what you can believe.

### Drawing the maps

![5 of 15 maps are drawn](docs/screenshots/readme-drawing.jpg)

**You can leave this page.** Each map appears as it is drawn, with the time it took.

### Three maps

![PCA, t-SNE and UMAP side by side](docs/screenshots/readme-three.png)

**Point at a star.** The same row lights up on all three maps.

### Class separation

![Can the class be seen from the neighbours](docs/screenshots/readme-classes.png)

**Islands need not be your classes.** The differences come with ranges, so you know if they are real.

### Workbench

![Dense and wide, does the map show it](docs/screenshots/readme-workbench.png)

**Watch t-SNE at work, and see it mislead.** Two groups, one ten times as wide.

## The app

| | |
|---|---|
| ![Pictures](docs/screenshots/02-pictures.png) **Map.** Zoom, switch methods, show the rows as pictures. | ![Selection](docs/screenshots/03-selection.png) **Select.** Draw a line around an island and read what makes it different. |
| ![Three maps](docs/screenshots/04-three.png) **Three maps.** One row lights up on all of them. | ![Class separation](docs/screenshots/05-classes.png) **Class separation.** Who sits among whom, with ranges. |
| ![Trust](docs/screenshots/06-trust.png) **Can you trust it?** Neighbours, distances, pure noise, a second try. | ![Components](docs/screenshots/07-components.png) **Components.** What the directions of PCA are made of. |
| ![Settings](docs/screenshots/08-settings.png) **Settings.** Perplexity and neighbours side by side. | ![Decision](docs/screenshots/09-decision.png) **Which map?** Say what you need, and see the sum behind the answer. |
| ![Workbench](docs/screenshots/10-workbench.png) **Workbench.** Watch t-SNE at work, and see it mislead. | ![Dark](docs/screenshots/11-dark.png) **Dark colours.** |

Also inside: new rows are placed on a finished map (file, unseen rows, or API), a [report](docs/screenshots/12-report.png) to print, a Python script that draws the maps without DataGalaxy, search with `Ctrl+K`, notifications, and profiles.

## Use your own data

CSV, Excel or Parquet, up to 100 MB, with at least 200 rows and three columns besides the label. The label can have up to 12 classes. A number is cut into four groups. Columns that are the pixels of square pictures are recognized by their names, such as `pixel_0`.

A study draws 15 maps. With 3,000 rows this takes about a minute on two cores.

## API

Create a key under Account, then:

```python
import requests

r = requests.post(
    "http://localhost:8000/api/v1/studies/STUDY_ID/place",
    headers={"Authorization": "Bearer YOUR_KEY"},
    json={"rows": [{"column": "value"}]},
).json()
for row in r["results"]:
    print(row["likely class"], row["umap_x"], row["umap_y"])
```

## Folders

```text
backend/datagalaxy/
├── engine/
│   ├── maps.py      PCA (written out), t-SNE, UMAP, pure noise
│   ├── measure.py   separability, trust, distances, groups
│   ├── choose.py    the criteria and what each goal needs
│   ├── study.py     the whole experiment
│   ├── data.py      reads tables, labels, scales, pictures
│   └── codegen.py   the Python script to download
├── live.py          selections, pictures, new rows
├── api.py           accounts, studies, public API
└── jobs.py          runs studies in the background
backend/samples/     four real data sets (see data/README.md)
frontend/src/        React and TypeScript, maps drawn on canvas
scripts/             builds the samples and the numbers of the report
```

```bash
cd backend  && pip install -r requirements-dev.txt && python -m pytest   # 24 tests
cd frontend && npm ci && npm test                                        # 10 tests
python run.py --build                                                    # after changes in frontend/src
```

PCA is computed from the singular values in this project. t-SNE comes from scikit-learn and UMAP from umap-learn. The small t-SNE on the workbench is written from scratch in TypeScript.

## Limits

- The maps show at most 6,000 rows, chosen at random.
- Labels with more than 12 classes are not supported, because nobody can tell so many colours apart.
- t-SNE has no rule for new rows. The app puts them between their nearest neighbours and says so.
- The weights behind the recommendation are a proposal. You can change them.

## Author

**Muhammad Saad Jadoon**, University of Haripur
[Portfolio](https://muhammadsaadjadoon.netlify.app) | [LinkedIn](https://www.linkedin.com/in/muhammad-saad-jadoon) | [GitHub](https://github.com/muhammadsaadjadoon)

© 2027 Muhammad Saad Jadoon. All rights reserved. This project is not open source.
