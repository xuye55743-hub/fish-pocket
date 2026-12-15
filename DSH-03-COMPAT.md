# DSH 0.3 compatibility candidate

Based on Fish Pocket by imsai-sh: https://github.com/imsai-sh/fish-pocket . For personal evaluation; not an official build. Original licensing and attribution remain unchanged.

- Target DSH 0.3.0-rc.2, matching Desktop NEXT 2.0.28.
- Updated existing Harness dependency pins; three old override names not listed in the matching NEXT runtime are removed provisionally. The version audit rejects mixed 0.2/0.3 dependency graphs.
- Keep original native iOS runtime, SwiftUI, voice, speech, iCTRL, Python, filesystem and permission implementations unchanged pending compatibility tests.
- CI resolves a fresh lockfile, runs the original engine tests including overlay profile tests, and attempts the original iOS bundle assembly. The checked-in lockfile is still the baseline until successful dependency resolution can be retrieved and reviewed.
- Community plugin metadata is checked separately. dshmarket and Agent Bridge are NOT automatically installed or enabled; native desktop Computer Use cannot replace iCTRL. New frontend features, Office migration, plugin lifecycle and rollback need separate implementation and tests.
- No IPA is published by this workflow; a private build destination and Xcode 27+ are needed for a personal modified build. Do not treat an engine test as device validation.
