# Live in Bonn Photo Gallery Batch Script

`scripts/stammtisch-fotos-add.mjs` processes, strips EXIF/GPS metadata from, resizes, and encrypts photos for `/de/live-in-bonn/fotos`.

## Expected Batch Folder Layout

```
<batch-dir>/
  draussen/   # resized to max 1600px long edge (thumb 600px)
  drinnen/    # resized to max 1600px long edge (thumb 600px)
  trivia/     # tab "Denksport", resized to max 2400px long edge (thumb 600px)
  danach/     # resized to max 1600px long edge (thumb 600px)
```

Subfolders are optional (any missing subfolder is skipped). Files inside each subfolder are added in natural filename order (e.g. `01.jpg`, `02.jpg`, ...).

## Usage

Always pass the password via the `STAMMTISCH_FOTOS_PASSWORD` environment variable (never as a CLI argument):

```bash
# Append a new batch without re-encrypting existing photos:
read -rs -p "Gallery password: " STAMMTISCH_FOTOS_PASSWORD; echo
export STAMMTISCH_FOTOS_PASSWORD
node scripts/stammtisch-fotos-add.mjs /path/to/batch2
unset STAMMTISCH_FOTOS_PASSWORD

# Replace everything from scratch (for example replacing preview samples with the full batch1):
read -rs -p "Gallery password: " STAMMTISCH_FOTOS_PASSWORD; echo
export STAMMTISCH_FOTOS_PASSWORD
node scripts/stammtisch-fotos-add.mjs /path/to/batch1 --reset
unset STAMMTISCH_FOTOS_PASSWORD
```

### Put new photos first

Add --prepend to insert the batch ahead of the existing photos in each section it touches (files keep their order within the batch). Existing .bin files are not touched. To prepend in one section and append in another, run the script twice with two batch folders.

## Output

- Encrypted manifest: `src/data/live-in-bonn-fotos.enc.json`
- Encrypted thumbnails and full images: `public/live-in-bonn/fotos/<32-hex>.bin`

Requirements: Node 22+ and Python 3 with Pillow (`PIL`).
