# Recipes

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
- `src/client/`: what the browser runs. `groceries.mjs` adds up the ingredients.
- `vendor/design-system/`: a copy of the shared look. Change it in the design-system project, then run `npm run sync-design`.

## Commands

```sh
npm install
npm run build        # writes _site/
npm test             # needs Google Chrome
npm run lint
npm run screenshots -- <folder>
```

## Writing a recipe

Sign in at app.pagescms.org with GitHub and give it access to this repository only.
A new kind of field goes in both `.pages.yml` and `src/recipe.mjs`: the form deletes anything it has no field for.

- A variation lists only what differs: `changed` ingredients (new or with a new amount) and `leftOut` ones.
- Units: g, kg, ml, l, tsp, tbsp, cup, tin, clove, bunch, or none.
- Use the same name for the same ingredient, or the grocery list shows it twice. Simple plurals are handled.
- The build stops and names the file if something is wrong.

## Not done yet

- The two recipes are samples, and publishing is not set up.
- The form has no photo field: Pages CMS does not remove the location data phones hide in photos.
