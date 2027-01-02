<img src="assets/icon.png" width="76" align="right" alt="Local Image Library">

# Local Image Library

**ComfyUI 本地图库 · v1.0.3**　 [Curiann · 哔哩哔哩](https://space.bilibili.com/3747603818745002?spm_id_from=333.1007.0.0)　 [English ↓](#english)

在 ComfyUI 里直接浏览电脑上已有的图片文件夹，选图、裁剪，再把图片和提示词送进工作流。无需把素材复制到 `input`，裁剪也不会改动原图。

<a id="preview"></a>

![图库瀑布流 · Masonry gallery](assets/gallery.png)

<p align="center">
  <img src="assets/node.png" width="22%" alt="节点预览 · Node preview">
  <img src="assets/crop.png" width="74%" alt="大图裁剪 · Crop editor">
</p>

## 主要功能

- **多目录图库**　把多个硬盘上的文件夹放在一起浏览。按路径、分类或子目录筛选，也可以搜索文件名、收藏图片、回看最近使用。
- **网格与瀑布流**　按住 Ctrl 滚动滚轮调整缩略图大小。按住 Ctrl 点击可多选分类，Shift 点击可连续选择。Mac 上用 Command 代替 Ctrl。
- **整理分类**　按 Tab 展开或收起分类栏。多选后拖动可成组排序，右键可置顶、置底或隐藏。
- **快速挑图**　网格与瀑布流支持每行 5–20 张，点击月亮切换夜间模式。悬停按 S 收藏或取消收藏，右键可复制像素比。
- **删除图片**　悬停或查看大图时按 Delete，确认后原图会移入系统回收站，同名 TXT 保留。
- **直接裁剪**　双击节点预览或图库大图，可自由裁剪、选择预设比例或输入宽高比。可粘贴 `1920×1080` 设置比例。按 Enter 确认，Esc 取消。切换图片后裁剪清除，切回来显示原图。
- **批量选图**　每次点击运行都从当前预览开始。同一批从第二张起按顺序或随机换图，结束后停在最后实际使用的图片上。

## 安装

在 ComfyUI Manager 中搜索 **Local Image Library**，确认作者为 **Curiann** 并选择 1.0.3。若尚未显示该版本，可按以下步骤手动安装。升级时只保留一份插件。

1. 在 GitHub 点击 **Code → Download ZIP**，解压后将包含 `__init__.py` 的文件夹改名为 `ComfyUI-Local-Image-Library`。
2. 将整个文件夹放进 ComfyUI 的 `custom_nodes` 目录，确认文件位置为 `ComfyUI/custom_nodes/ComfyUI-Local-Image-Library/__init__.py`。
3. 在插件目录中使用 ComfyUI 的 Python 环境运行 `python -m pip install -r requirements.txt`，安装回收站组件。
4. 完整重启 ComfyUI，刷新页面，双击画布搜索 **Local Image Library**。

## 第一次使用

点击节点上的 **添加图片目录**，选择各分类的上一级文件夹，点 **保存并刷新**。以后可在 **设置 → 添加图片目录** 管理更多路径。

```text
图库/                 ← 选择这一层
├── 封面.jpg          → 未分类
├── 人像/             → 分类
│   ├── 晴天.jpg
│   └── 夜景/         → 子目录
│       └── 街灯.jpg
└── 风景/             → 分类
```

选择“人像”后，“全部子目录”会显示晴天和街灯两张图。选“夜景”则只显示街灯。

点击缩略图查看大图。用 **← / →** 浏览相邻图片，按 **R** 随机预览。选好后点 **使用此图片 → ComfyUI**。如果在大图里裁剪，确认裁剪后再点使用。

节点输出 `image`、`mask`、`prompt`、`width`、`height`。默认优先读取同名 TXT 的提示词。例如，`001-海边日落.png` 会先读取 `001-海边日落.txt`，没有可用的 TXT 时，提取文件名中自定义字符首次出现后的文字。例如将自定义字符设为 `-`，就会输出“海边日落”。在 **设置 → 提示词设置** 中填写自定义字符。没有可用的 TXT 且字符留空或未匹配时，提示词为空。

> 适用于本机运行的 ComfyUI。Windows 已实测，macOS 和 Linux 已做兼容性适配，尚未实机验证。

## 许可证

Copyright © 2026 Curiann。项目采用 [GNU GPL 第 3 版](LICENSE)（GPL-3.0-only）。第三方内容的许可见[来源与致谢](THIRD_PARTY_NOTICES.md)。

---

## English

**Local Image Library for ComfyUI · v1.0.3**　 [Curiann on Bilibili](https://space.bilibili.com/3747603818745002?spm_id_from=333.1007.0.0)　 [中文 ↑](#local-image-library)　 [Preview ↑](#preview)

Browse your existing image folders inside ComfyUI. Pick a reference, crop it, and send the image and its prompt into your workflow. Files stay in place, and cropping leaves the originals untouched.

### Features

- **Multiple folders** — Browse images across drives. Filter by source, category, or subfolder, search by filename, and revisit favorites and recent images.
- **Grid and masonry views** — Use Ctrl + mouse wheel to resize thumbnails. Ctrl-click to toggle categories or Shift-click to select a range. On Mac, use Command instead of Ctrl.
- **Organize categories** — Press Tab to expand or collapse categories. Drag selected tabs together or right-click to move them to the start or end, or hide them.
- **Review images** — Choose 5–20 columns or click the moon for night mode. Hover and press S to toggle a favorite. Right-click to copy the aspect ratio.
- **Delete an image** — Press Delete over a thumbnail or in the large preview. After confirmation the original moves to the system trash. Its matching TXT file stays in place.
- **Built-in cropping** — Double-click the node preview or the large image to crop freely, select a preset, or enter a custom ratio. Paste `1920×1080` to set a ratio. Press Enter to confirm or Esc to cancel. Switching images clears the crop. Returning to the image shows the original.
- **Batch selection** — Every run starts with the current preview. From the second image in a batch, advance in order or draw randomly. The last image used stays visible.

### Installation

Search ComfyUI Manager for **Local Image Library** by **Curiann**. If 1.0.3 is unavailable, install manually below. Keep only one copy of the plugin.

1. Choose **Code → Download ZIP** on GitHub and extract the archive. Rename the folder containing `__init__.py` to `ComfyUI-Local-Image-Library`.
2. Move that folder into `custom_nodes`. Check that the file is at `ComfyUI/custom_nodes/ComfyUI-Local-Image-Library/__init__.py`.
3. In the plugin folder, run `python -m pip install -r requirements.txt` with ComfyUI’s Python environment to install Send2Trash.
4. Restart ComfyUI, refresh the page, and double-click the canvas to search for **Local Image Library**.

### First use

Click **Add image folder** on the node, select the parent of your category folders, and click **Save & refresh**. Manage additional sources under **Settings → Add image folder**.

```text
Library/               ← Select this folder
├── Cover.jpg          → Uncategorized
├── Portraits/         → Category
│   ├── Daylight.jpg
│   └── Night/         → Subfolder
│       └── Streetlight.jpg
└── Landscapes/        → Category
```

In Portraits, **All subfolders** shows both Daylight and Streetlight. Choose **Night** to see only Streetlight.

Click a thumbnail to open the viewer. Use **← / →** for adjacent images or **R** for a random preview. Click **Use image → ComfyUI** to send your selection to the node. If you crop in the viewer, confirm the crop first.

The node outputs `image`, `mask`, `prompt`, `width`, and `height`. By default, `001-sunset.png` reads its prompt from `001-sunset.txt`. Without a matching TXT, the node uses the text after the first occurrence of the custom separator. For example, setting it to `-` gives `sunset`. Set the separator in **Settings → Prompt**. Without a usable TXT, a blank or unmatched separator leaves the prompt empty.

> For local ComfyUI installations. Tested on Windows. macOS and Linux support has been implemented but has yet to be verified on those systems.

### License

Copyright © 2026 Curiann. Licensed under the [GNU General Public License, version 3 only](LICENSE) (GPL-3.0-only). See [third-party notices](THIRD_PARTY_NOTICES.md) for other applicable licenses.
