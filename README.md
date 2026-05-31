# LEDs

A simple React Native app to make it easy to control 2 different lights at once

- Wall: Govee Neon Rope Light 2 through the Govee cloud API
- BLE light: Philips Hue-compatible light strip through Bluetooth LE

## Run

```sh
npm install
npm run typecheck
npm start
```

The BLE adapter requires a development build, not Expo Go:

```sh
npm run dev-build:ios
```

After the app is installed on the phone, use the setup screen to enter the Govee API key, discover/select the Wall device, scan/select the Hue BLE device, then test and save each one.

For later JS-only iterations with the development build already installed:

```sh
npm run dev-client
```

## Notes

- Govee credentials are stored with `expo-secure-store` on iOS.
- Web preview falls back to AsyncStorage for local UI testing only.
- Hue BLE is implemented behind the light adapter interface. Some protected Hue control characteristics reject reads/writes until the central has an encrypted BLE link. If BLE commands fail with `Insufficient Encryption` or `attErrorCode=15`, put the light in pairing mode from the Hue app with Settings > Voice Assistants > Amazon Alexa or Google Home > Make Discoverable, then retry from LEDs and accept any iOS Bluetooth pairing prompt.
- Native Govee/Hue app automations are not managed or modified (yet)
