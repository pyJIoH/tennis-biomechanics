# tennis-biomechanics

Review a tennis serve frame by frame, compare two attempts at contact and take one cue back to the court. The app runs on your computer and reads recordings from a local folder.

![Serve review at trophy position with a joint overlay, four synchronized motion graphs and a coaching cue](docs/review.png)

*The screenshots show the running app with a synthetic player and scripted landmarks. The repository contains no recordings. You can reproduce the example with `npm run demo`.*

## Quick start

Tested on Apple Silicon macOS with Node.js 24, npm 11, Python 3.12 and Chrome. The setup scripts use a POSIX shell and `curl`. Install [uv](https://docs.astral.sh/uv/) or make Python 3.12 available as `python3`.

```sh
git clone https://github.com/pyJIoH/tennis-biomechanics.git
cd tennis-biomechanics
npm run setup
npm start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173) in Chrome. Setup installs dependencies and verifies the downloaded MediaPipe model. Video processing runs locally. Stop the server with **Ctrl+C**.

**Want to try it before filming?** Run `npm run demo` after setup and open [127.0.0.1:4175](http://127.0.0.1:4175). The demo builds two example sessions in a temporary folder separate from your library. Its numbers illustrate the interface and have no coaching value.

## Review your first serve

1. **Load a clip.** Put an MP4 or MOV in `./videos/` and click **Refresh** in the library. The first scan creates playback copies and indexes source timestamps.
2. **Choose one attempt.** In **Trim & details**, set the in and out frames, choose **Serve**, and enter your serving hand and camera view. Use **+** for another attempt in the same recording.
3. **Check the motion.** Select the player, run **Track player & ball** and press **M** to mark the phases. Use the arrow keys to step through contact. **Fix points** lets you correct body, ball and racket positions or mark them hidden.
4. **Test one change.** Click a finding to replay its evidence. Compare the baseline and cue sets in the 10-minute court test. **Save session** stores the review locally. **Export lesson** prints an annotated lesson or saves it as a PDF.

Other strokes, rallies and matches can be trimmed, tagged and annotated. Coaching rules currently cover serves.

## See the movement

![Serve guide with a close-up comparison of the measured front leg and a blue rehearsal preview](docs/serve-guide.png)

In **Serve guide**, pick a phase and select **Focus line** to enlarge the front leg, tossing arm, hitting arm or trunk. Lime follows your visible joints. Blue shows an adjustable rehearsal using your projected proportions, or a second serve you select. Changing the preview leaves your measurements untouched.

Use **Compare** to synchronize two recordings at contact or jump to corresponding phases. A reference can be another attempt or a professional clip you have permission to use. Camera angle, handedness and serve type matter when interpreting the difference.

## What the camera can tell you

- The video, filmstrip and charts share a playhead. The plots show projected knee bend, tossing-arm position, hitting-elbow angle and wrist height. Missing points leave gaps.
- A single view cannot establish true shoulder rotation, pronation, joint loads or power transfer. The guide gives a movement to explore. There is no universal target pose.
- **Speed** reports an approximate early flight average only after you verify the timing, scale and ball track. Otherwise it displays **Speed unavailable**. Radar readings stay separate. [How to film and calibrate a serve](docs/guide.md#next-recording-and-approximate-speed)

The phase definitions draw on the [eight-stage serve model](https://pubmed.ncbi.nlm.nih.gov/23016050/). The [2024 review of serve biomechanics](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2024.1432030/full) explains why measurements from different views and methods need care.

## Privacy and storage

The service binds to loopback. It has no login, so keep the port private. The app opens originals read-only. Deleting a session leaves the original recording intact.

| Location | Contents |
| --- | --- |
| `videos/` | Your original recordings |
| `.private/library/` | Playback copies, thumbnails, timestamps, annotations and sessions |
| `.models/` | Downloaded pose model |
| `output/` | Optional local exports |

Git ignores these folders. Keep exported PDFs and other personal files outside tracked directories. [Storage, conversion and troubleshooting](docs/guide.md#files-privacy-and-conversion)

## Development

The interface uses React, TypeScript and Canvas. A local FastAPI service handles video decoding with PyAV, body landmarks with [MediaPipe](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) and object tracking with OpenCV.

```sh
npm test
npm run test:browser
```

`npm test` builds the client before running the TypeScript and Python tests. The browser tests use installed Chrome and temporary libraries on ports 4174 and 4175. Stop the demo before running them. No personal library is required. To check timestamps against your own indexed clips, run `.venv/bin/python -m tests.verify_recordings` locally. This checks frame registration. Always inspect the overlays visually.

[Full review guide](docs/guide.md) · [Serve rules](src/serve.ts) · [Pose comparisons](src/guide.ts) · [Speed calculation](src/flight.ts) · [Local tracking](server/vision.py)
