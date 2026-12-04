# Classifier test photos

These photos come from the TrashNet dataset by Gary Thung and Mindy Yang. They are used by the browser tests. [TrashNet source](https://github.com/garythung/trashnet/tree/6fa2b878c6c1b4304b91109070ce0edf9279bb31)

| Fixture | Original photo |
|---|---|
| `plastic.jpg` | `plastic/plastic406.jpg` |
| `paper.jpg` | `paper/paper26.jpg` |
| `metal.jpg` | `metal/metal208.jpg` |
| `glass.jpg` | `glass/glass490.jpg` |
| `unknown.jpg` | `trash/trash67.jpg` |
| `cardboard.jpg` | `cardboard/cardboard1.jpg` |

The YOLO evaluation uses hand-labeled visible object bounds in [recognition-labels.json](recognition-labels.json). The two bottle photos share the checkpoint’s object label even though one bottle is glass and one is plastic. Cardboard is a negative for this checkpoint. The five positive annotations describe visible objects and were drawn without using the model’s predictions.
