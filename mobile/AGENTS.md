# Expo guidance for this app

Expo ships breaking changes in every SDK release: APIs you remember may be renamed, moved or removed. Before writing code that uses an Expo or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Read the matching docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, https://docs.expo.dev/llms.txt lists all Expo docs.

## Commands

```bash
npx expo install <package>  # always use this to add a package: it picks an SDK-compatible version
npx expo install --fix      # fix incompatible package versions
npx expo-doctor             # find dependency and config problems
npx tsc --noEmit            # check the types
```

## Rules

- `ios/` and `android/` are generated. Never create or edit them by hand: configure native behavior in `app.json` and config plugins.
- Expo Go contains only its bundled native modules. After adding a library with native code, build the development app again: `npx expo run:ios`.
- Prefer Expo modules over third-party libraries.
