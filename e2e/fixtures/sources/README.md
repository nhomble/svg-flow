# Fixture sources

`flow-*.svg` and `nested-*.svg` show the same two diagrams drawn by different tools.
The SVGs are real, unedited exports, except that a remote font import was removed
from `flow-beautiful-mermaid.svg` to keep the tests offline.

| Tool | Version | Command |
|---|---|---|
| Graphviz | 12.2.1 | `dot -Tsvg flow.dot -o flow-graphviz.svg` |
| PlantUML | 1.2026.10 (MIT build) | `java -jar plantuml.jar -tsvg -pipe < flow.puml > flow-plantuml.svg` |
| draw.io desktop | 33.0.9 | `draw.io -x -f svg -o flow-drawio.svg flow.drawio` |
| D2 | `@terrastruct/d2` 0.3.0 | `compile` then `render` from its JavaScript API |
