# VARK translation workflow

This folder contains the VARK questionnaire data in [vark.json](./vark.json).
The backend uses the JSON structure to map questions and answers, so translations
must never change the structure of the file.

## Supported locale keys

Each `question` and each answer option must contain these keys in the existing
order:

```text
fr, en, ar, de, esp, it, ko, ja, zh, pt, tr, ru
```

The key `esp` is intentional. Do not rename it to `es`, because the frontend and
backend may use `esp` as the mapping key.

## Safe translation process

1. Read the JSON as UTF-8 and parse it before editing it.
2. Use the English value (`en`) as the source for every translation.
3. Translate only string values. Never translate or rename:
   - `VARK`
   - `question`
   - `options`
   - option keys `V`, `A`, `R`, and `K`
   - locale keys
4. Add or replace the locale values inside the existing objects. Do not create a
   separate translation structure.
5. Keep all questions and options. The number of questions and the option keys
   must remain unchanged.
6. Write the result back as valid UTF-8 JSON.
7. Run the structural validation below before finishing.
8. Review a few translations manually, especially punctuation, formal/informal
   tone, and languages that use non-Latin scripts.
9. Delete any temporary translation script after the file is updated.

## Recommended automation

For a large file, use a temporary Node.js script rather than manually editing
hundreds of lines. A safe script should:

- load the JSON with `fs.readFileSync(path, 'utf8')`;
- collect the English question and option strings;
- translate each unique English string once per target locale;
- reuse translations for duplicate source strings;
- assign the result to `item.question[locale]` and
  `item.options[optionKey][locale]`;
- save with `JSON.stringify(data, null, 2)` and UTF-8 encoding.

The previous VARK translation used the public Google Translate endpoint through
Node's built-in `fetch`. For future projects, use an approved translation API
and follow its rate limits and terms. Do not send private or sensitive content
to a public service.

## Structural validation

Run this from the backend project root after translating:

```powershell
node -e "const fs=require('fs'); const d=JSON.parse(fs.readFileSync('src/data/vark/vark.json','utf8')); const locales=['fr','en','ar','de','esp','it','ko','ja','zh','pt','tr','ru']; if(!Array.isArray(d.VARK)) throw Error('VARK must be an array'); for(const [i,item] of d.VARK.entries()){ if(JSON.stringify(Object.keys(item.question))!==JSON.stringify(locales)) throw Error('Invalid question locales at '+i); for(const key of ['V','A','R','K']){ if(!item.options[key]) throw Error('Missing option '+key+' at '+i); if(JSON.stringify(Object.keys(item.options[key]))!==JSON.stringify(locales)) throw Error('Invalid option locales at '+i+' '+key); for(const locale of locales) if(typeof item.options[key][locale]!=='string' || !item.options[key][locale].trim()) throw Error('Empty option translation at '+i+' '+key+' '+locale); } for(const locale of locales) if(typeof item.question[locale]!=='string' || !item.question[locale].trim()) throw Error('Empty question translation at '+i+' '+locale); } console.log('VARK translation structure is valid:', d.VARK.length, 'questions');"
```

Also check that the translated values are not accidentally still English:

```powershell
node -e "const d=require('./src/data/vark/vark.json'); const locales=['de','esp','it','ko','ja','zh','pt','tr','ru']; let same=0; for(const item of d.VARK){ for(const l of locales){ if(item.question[l]===item.question.en) same++; for(const option of Object.values(item.options)) if(option[l]===option.en) same++; }} if(same) throw Error(same+' translated values are identical to English'); console.log('No translated values are identical to English');"
```

## Important rules

- Preserve the English text; it is the source of truth.
- Do not translate code-like identifiers or option labels.
- Do not use a React/frontend translation library to rewrite this backend file.
- Do not change JSON nesting, array order, or locale names.
- Keep the file valid JSON and verify it before committing.
