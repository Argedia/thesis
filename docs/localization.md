# Localization contract

The platform supports `en` and `es`. English is the default and the fallback
locale. Platform UI and official campaign text are authored in both languages;
they must never rely on machine translation at render time.

## Platform and campaign

- Put visible platform strings in `app/src/i18n.ts` under the same key in both
  locales.
- Keep executable tokens unchanged: LevelScript keywords, operation names,
  validators, identifiers, JSON keys, and saved IDs are not translatable UI.
- Official campaign title and description text is resolved through
  `features/campaign/campaign-content.ts`, rather than the source language of
  the level JSON. This prevents the campaign from becoming mixed-language when
  the interface locale changes.

## Community levels

Community content belongs to its author. `metadata.contentLanguage` states the
language of `title` and `description`. `metadata.translations` is a cache of
display-only translations keyed by target language:

```json
{
  "contentLanguage": "es",
  "translations": {
    "en": {
      "title": "Move the top value",
      "description": "Move the top value from A to B."
    }
  }
}
```

The original remains canonical. The catalog uses a cached translation only when
the visitor selected another supported locale and clearly labels it, with a
control to show the original. It never alters the level program or validation
content.

## Translation service boundary

Automatic community translation is a server responsibility. A future Edge
Function may receive only `title`, `description`, source locale, and target
locale; it must store a reviewed/cached result in `definition.metadata`
`translations`. It must not receive LevelScript, editor documents, validators,
or user credentials from the client.

Do not add a provider key to the web application. Before enabling a provider,
add an authenticated server endpoint, rate limits, source/target validation,
and a clear disclosure in the UI. The existing JSONB `definition` column keeps
the contract backwards compatible; a separate searchable translation index is
only warranted after catalog search needs translated text at scale.

## Review checklist

- Add both EN and ES strings for any new UI key.
- Verify a locale switch while each affected screen is open.
- Use authored translation for platform and campaign copy.
- Preserve community originals and never translate executable content.
