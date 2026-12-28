# Recipes

Live at https://recipes.amoraide.dev/.

A small website for recipes, the variations tried, a review of each, and one grocery list for whatever is picked.
Anyone can read it. Only people who can change this repository can add recipes.

```mermaid
flowchart LR
  F[Form: Pages CMS] -->|each save is a commit| C
  C[content/*.json] --> B[npm run build]
  D[vendor/design-system] --> B
  B --> S[_site/]
  S --> G[Grocery list, kept on the visitor's device]
```

- `content/`: one file per recipe. `chili.json` shows every field in use.
- `.pages.yml`: the fields of the editing form.
- `src/recipe.mjs`: checks recipe files and applies variations.
- `src/client/`: what the browser runs. `groceries.mjs` multiplies and adds up the ingredients, and `lively.mjs` holds the small movements, which stop with less motion.
- `src/pages.mjs`: the pages. The bar (`nav.html`) and the footer (`footer.html`) are copied into every page from the shared look.
- `src/client/shared-bar.js`: once a page has loaded, asks `https://amoraide.dev/shared/bar.js` for the newest bar and footer, so publishing my website updates them here too. If it does not answer, the page keeps its own copies.
- `account.js` asks `auth.amoraide.dev` who is signed in, for the account link in the bar.
- `vendor/design-system/`: a copy of the shared look. Change it in the core-design-system project, whose `npm run release` opens a pull request here. To try a change first, run `npm run sync-design`.

## Commands

```sh
npm install
npm run build        # writes _site/
npm test             # needs Google Chrome; also uses WebKit if installed (npx playwright install webkit)
npm run lint
npm run screenshots -- <folder>
```

## Writing a recipe

Sign in at app.pagescms.org with GitHub and give it access to this repository only.
A new kind of field goes in both `.pages.yml` and `src/recipe.mjs`: the form deletes anything it has no field for.

- A variation lists only what differs: `changed` ingredients (new or with a new amount) and `leftOut` ones.
- `servings` is for making the recipe once. The grocery list multiplies it, and shows no servings without it.
- Units: g, kg, ml, l, tsp, tbsp, cup, tin, clove, bunch, or none.
- Use the same name for the same ingredient, or the grocery list shows it twice. Simple plurals are handled.
- The build stops and names the file if something is wrong.

## Publishing

Every change to `main` is checked and published by `.github/workflows/pages.yml`, but only while the repository is public.
If a recipe has a mistake, the last good version stays online and the run in the Actions tab names the file.
The build adds a content hash to the style and script addresses, so no one gets an old saved copy.
Publishing stops while the footer's support address is not filled in (`tools/check-publish.mjs`). Fill it in in the core-design-system project.
The browser tests use `test/sample/`, so real recipes can be changed freely.

## Not done yet

- The form has no photo field: Pages CMS does not remove the location data phones hide in photos.
