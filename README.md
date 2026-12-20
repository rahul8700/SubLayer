# SubLayer

A Manifest V3 browser extension that displays timed subtitles over a web video. Bring your own UTF-8 SRT or WebVTT file, or use the online search controls.

## Load the extension

1. Download and extract the source. Open the extensions manager in a Chromium browser, such as `chrome://extensions`.
2. Enable Developer mode, choose **Load unpacked** and select the folder containing manifest.json.
3. Start a web video, open SubLayer and choose your subtitle file. Test on a page with a standard HTML video player.

## Test a cue

Save this as `example.srt` using UTF-8. Play from the beginning and check that the line appears at one second.

```text
1
00:00:01,000 --> 00:00:03,000
A short caption.
```

The parser accepts comma and decimal time separators. Files with no valid timed cues are rejected. Restricted browser pages, unusual players and embedded frames can limit injection.

## Permissions and privacy

The popup uses activeTab and scripting to reach the player and storage for preferences. Online lookup contacts external subtitle and metadata providers listed in manifest.json. Grant optional site access only when needed. Use local files to avoid sending search terms to providers.

See parser.js for cue handling, online.js for provider calls and popup.js for player controls. To report a timing issue, provide a synthetic cue, browser version and expected timestamp.
