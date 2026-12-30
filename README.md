# Sketchnote

Sketchnote is an Obsidian plugin to draw sketchnotes: one page that mixes hand-drawn pictures and handwritten text, organised by one of seven structures. Everything stays in your vault, in a single file with the extension `.sketchnote`.

## What it does

A sketchnote is a page of a size you choose (A5, A4, A3, wide, square or your own), laid out freely (you trace the zones where you want them, then move and resize them) or by one of seven structures: linear, radial, vertical, path, modular, skyscraper or popcorn. Each structure gives zones, and each zone is drawn on directly, with a double click. The page then shows the whole sketchnote and the drawing mode zooms on one zone.

The drawing tools are a hand-drawn look for shapes (rectangle, diamond, ellipse, triangle), comic bubbles and festoons with several forms, lines and arrows with heads, a freehand pen with seventeen brushes (pencil, felt, ink, nib, watercolour, gouache, pastel, charcoal and more) shown in a floating menu, small shapes to stamp, an eraser that never destroys anything (the passes can be taken away again), and text in handwritten fonts with distortions such as an arc or a wave. Their settings are in a floating window that names the tool or the object, that you can move, fold or close (the palette button opens it again).

Pictograms come from two icon sets (Lucide, which Obsidian provides, and about 1,500 outline icons of Tabler) and from your own SVG files. Pictures of your vault can be placed on the page. The Emojis button opens the emoji panel of your computer (or a pasted emoji): the colour emojis you choose arrive on the page as pictures. An animated GIF keeps its animation on the page when it is dragged from a folder onto the page or chosen in the vault; a GIF pasted from the clipboard is a still picture. Two floating windows build a little man (eight poses, fifteen expressions, thirty objects to hold, clothes) and a character in the style of an identikit portrait (face shapes, hair, hats, beards, glasses, skin and hair colours). A library keeps the drawings you want to reuse.

Every element can be moved, resized, turned, mirrored, grouped, locked, given a shadow, a reflection or an opacity. A page is exported as PNG, JPG, SVG or PDF, with a transparent, white or coloured background and in colour, shades of grey or black and white, or sent to a printer on A4 or A3.

## Screenshots

The pen with its floating menu of brushes, text in handwritten fonts, comic bubbles and stamps:

![The pen tool, its brushes and a hand-drawn house](docs/images/pen-brushes.png)

The little man window (poses, expressions, objects to hold) and the speech bubbles:

![The little man window with poses and expressions](docs/images/little-man.png)

3D solids lit by a light that can be moved, with the colour window:

![3D solids and the colour window](docs/images/solids-colours.png)

## Install

Sketchnote is not yet in the list of community plugins. To install it with BRAT:

1. In Obsidian, open Settings, Community plugins, then install and enable BRAT.
2. Open the settings of BRAT, click Add beta plugin, paste `Bigorneau15652/sketchnote-obsidian`, then click Add plugin.
3. Enable Sketchnote in Community plugins.

## Use

Run the command Create a sketchnote from the command palette, or click the pencil in the ribbon or the action New sketchnote on the page of a new tab: an empty sketchnote opens. The Page settings button chooses the structure and the size of the page. Then double click a zone to draw in it. The button Back to the structure leaves the drawing mode. The column of buttons on the right of the drawing chooses the tool; each tool has a key (for example G for the eraser and P for the pen in the French version, E and P in the English one), which you can change in the settings of the plugin. Each press of Escape does one thing: it ends the line or the shape being drawn and goes back to the tool that selects, keeping the shape you just drew selected; the next press lets go of the selection (Escape never leaves the drawing mode). The command Drawing: Take the last tool again brings the last tool back. The functions that are not tools (icons, images, library, display, export, little man, character) are commands of the palette, so you can give each one a hotkey in the settings of Obsidian.

The command Create a sketchnote in the note asks a name, creates the page in a folder of the pages, writes its link (`![[page.sketchnote|Name]]`) alone on its line at the cursor of the note and opens the page beside the note. At each save, the plugin also writes a picture of the page beside it (`page.sketchnote.svg`): the plugin Bigorneau prints the sketchnotes of a note in its PDF, HTML and print exports with this picture. The setting Picture beside each page turns this off.

In the note, the link of a sketchnote written alone on its line is shown as the picture of the page, in the live preview and in the reading view. A click on the picture selects it and a double click opens the page on the right of the note. In the live preview, the corners on the right of the picture change its width: the width is written in the link (`![[page.sketchnote|Name|400]]`, the way Obsidian writes the width of an image) and the export of Bigorneau reads it. The pencil of the picture, or a cursor placed on the line, shows the text of the link again. The setting Show the sketchnotes in the notes turns this display off.

## Languages and settings

The plugin is in English and in French, and follows the language of Obsidian (French when Obsidian is in French, English otherwise). The settings hold the folders used for fonts, icons, pictures, the library and the exports, the zen mode, and the order and the visibility of the buttons.

## Privacy

The plugin makes no network request and sends nothing anywhere. Fonts, icons and the other data it needs are inside the plugin or in your vault.

## Development

Run `npm install`, then `npm test` for the tests and `npm run build` to make `main.js`. The changes of each version are in CHANGELOG.md, and the licences of the works the plugin bundles are in NOTICE and in the folder licences.

## Licence

MIT. French version: README.fr.md.
