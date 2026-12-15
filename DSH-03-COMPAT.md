# DSH 0.3 compatibility candidate

Based on Fish Pocket by imsai-sh: https://github.com/imsai-sh/fish-pocket . For personal evaluation; not an official build. Original licensing and attribution remain unchanged.

- Target DSH 0.3.0-rc.2, matching Desktop NEXT 2.0.28.
- Updated existing Harness dependency pins; three old override names not listed in the matching NEXT runtime are removed provisionally. The version audit rejects mixed 0.2/0.3 dependency graphs.
- Keep original native iOS runtime, SwiftUI, voice, speech, iCTRL, Python, filesystem and permission implementations unchanged pending compatibility tests.
- The committed lockfile pins the DS Bot 0.4.12 dependency graph from run 49476795648. Use `npm ci --ignore-scripts --no-audit --no-fund` in engine. The 0.4.13-alpha.4 matrix entry updates only the disposable checkout.
- Community plugin metadata is checked separately. dshmarket and Agent Bridge are NOT automatically installed or enabled; native desktop Computer Use cannot replace iCTRL. New frontend features, Office migration, plugin lifecycle and rollback need separate implementation and tests.
- No IPA is published by this workflow; a private build destination and Xcode 27+ are needed for a personal modified build. Do not treat an engine test as device validation.

## First CI findings and retry

Run 49462905350: dependency resolution failed because the existing 0.2 lockfile retained old peers. Community metadata passed. dshmarket 1.88.2 declares compatibility with the 0.3 prerelease range; the public Agent Bridge 1.1.0 excludes 0.3. DS Bot 0.4.7 has wildcard peers, including legacy executor packages, so compatibility remains unproven. The next run resolves from a clean lockfile and aligns existing shared official packages to the matching NEXT runtime. Do not use --force or --legacy-peer-deps. The original native phone features remain intact. No community plugin is auto-enabled before compatibility and permission review.

## Second CI findings and retry

Run 49463015927 found ds-bot 0.4.7 pulls optional legacy executor and fs-patch peers; fs-patch defaulted to 0.2.2-alpha.3 and Cordis to 4.0.6-alpha.2. Registry metadata verified fs-patch 0.3.0-rc.2, ds-bot 0.4.12 and 0.4.13-alpha.4. Align Cordis 4.2.0 and fs-patch 0.3.0-rc.2. Upgrade Bot dependency and builtin pin together. Test both Bot candidates without overriding old executor packages to nonexistent versions, and probe community market only after the original tests and iOS bundle assembly pass. No native phone modules changed. Community market is not enabled in a released app yet.

## Third CI findings

Run 49463313130 resolved both Bot versions and passed the official package consistency audit. Stable Bot: 382 tests, 318 passed, 39 failed (remaining skipped/todo); IPA assembly was not reached. Most cascading native tool failures trace to the removed appendPluginRecord export. Other confirmed changes include Cordis entryListSchema, chat preset filesystem tools, Bot IDs, connector gateway and request context. The next CI collects the installed upstream API exports and concrete source call sites so migration can preserve audit/approval semantics rather than silently drop records. No failed assertions are disabled.

## Native session migration

Run 49463743716 verified that appendPluginRecord, pluginRecordOf and Session moved intact from dsh-session to dsh-session-store. Update the two production import sites and their tests, keeping session records and original tool execution/permission logic. DS Bot 0.4.12's shared gateway URL predicate now covers custom connectors; apply the original private-network HTTP predicate there, preserving HTTPS and the existing scope, rather than rewriting unrelated provider checks. Re-run the original tests to verify the migration. Other API changes, including tool executor and chat preset, still need work.

## Fifth CI findings

Run 49464000884 stable Bot: 531 tests, 478 passed, 23 failed; 30 other results. The production session import migration removed cascading import errors, and the LAN gateway integration test now passes. The fail-closed warning test still pointed to the removed old patch site: update its fixture to the actual patch list, retaining the same assertions. Remaining work includes session construction, obsolete native executor and Office modules, runtime context, PTC, Bot IDs and the Cordis schema API. Gather exact replacement declarations before changing these integrations. No release or IPA yet.

## Seventh candidate

Run 49464595338: 479 passed and 22 failed. Update the model-route regression fixture to parse the unchanged overlay with the YAML library and its explicit JS tag handler, rather than import the removed Cordis schema. This restores the full route test suite, not a substitute assertion. Add a real engine boot smoke check in a clean temporary profile with no user credentials and a local HTTP response requirement; continue the existing regression tests even if startup fails, while keeping the overall job failed. Correct the declarations inspection path to lib/types and collect the exact session factory, configuration and prompt interfaces for remaining migrations. No release is ready.

## Eighth candidate

Seventh run 49465547719 stable Bot: 496 passed, 21 failed. The embedded engine emitted a web URL but its output masks the access token; the smoke probe must read the private web-url file rather than logs. Independently the boot log proves the Fish Pocket model route failed because the manually constructed Cordis context lacks new service infrastructure. Preserve the route-only adapter facade while proxying the actual context, including its scope and internal symbols. Fix the Bot config regression fixture to use the observed applyEntryPatches result's data array. Require the real HTTP boot plus no inactive entries or incompatible bundled plugins. The old session-delete plugin explicitly refuses 0.3; inspect available releases, do not bypass its compatibility guard. These candidate changes remain unverified until CI completes.

## Ninth candidate

Run 49466243684 metadata confirms session-delete 0.18.0 declares DSH >=0.2.2-rc.2 <0.4.0-0 and Node >=24. Upgrade the dependency and builtin pin together instead of bypassing the old plugin's safety guard. Update third-party notices for the stable Bot and session-delete versions. Actual activation and deletion behavior still require validation.

## Tenth candidate

Ninth run 49466662534: 497 passed, 20 failed. The session-delete version refusal no longer appears during boot. The real model route now reaches Cordis service registration, but stock piAiProviders is already registered. Namespace the secondary adapter's registry via the route-only reflection facade, leaving the stock registry intact; add a regression assertion with a preexisting stock registry. Probe the native speech status JSON API with the access token, rather than relying on the optional browser frontend. No successful IPA build yet.

## Eleventh candidate

Tenth run 49467952314: 497 passed, 20 failed. Boot no longer reports duplicate service registration or skipped bundles, and publishes a web URL. The native API probe received 401 because it used a bearer header, unlike the real Swift EngineClient, which exchanges the launch URL token for a session cookie with a 303 response. Reproduce the actual client authentication handshake in the smoke test and assert unauthenticated requests still fail. Gather upstream service prerequisites for remaining regression fixtures. This does not bypass authentication or change app permissions.

## Twelfth candidate

Eleventh run 49469804018: both Bot variants passed real engine startup with authenticated native API HTTP 200; stable 497 passed, 20 failed. Mount the real new session projection prerequisite in the system prompt regression fixtures. Verify exact text content under the new pi-ai text-block wire format. Keep the shell capability check, recognizing that git depends on its iOS native binding (checked when available, not on Linux). Migrate the connectors test sessions to real in-memory data and Session.fromData rather than obsolete Session.create; preserve all card assertions. Capture full upstream registry contracts before changing the native execution pipeline. No device feature has been removed; native pipeline, chat preset and Office still need migration and testing.

## Thirteenth candidate (2026-12-15)

Run 49470971532: stable 505 passed, 12 failed, 30 other tests; both engine startup smoke tests and community metadata checks passed. Prompt fixtures still have no active systemPrompt service after mounting the projection registry alone. Mount the actual session data service as well, and assert the service is present before exercising the unchanged prompt assertions. Inspect the replacement native registry, office skill and preset packages before migrating production execution. This candidate does not claim the remaining native, Office, PTC or preset failures are fixed. No security gates or tests removed.


## Fourteenth candidate (2026-12-15)

Run 49476795648 had nine stable failures. DSH now supplies its own chat preset, so replace its configuration in place. Keep the two read tools and explicitly disable write, edit and patch. The native CLI now uses scoped lookup and ToolStep declarations. Voice and chat handoff use AgentToolRegistry. The initial Bot id still comes from createSession after the folder recheck. Only the two China Qwen Token Plan providers accept the exact China endpoint documented by [Qwen Code](https://github.com/QwenLM/qwen-code-docs/blob/main/website/content/zh/users/configuration/auth.md).

The document tools use the DSH 0.3 skill activation and file authorization path with the iOS renderer in both input and output schemas. The real PTC worker exercises protocol 6, error responses, revocation and a subsequent run. Bound worker fan-out in the child-process argument matrix without dropping any call shape.

Node 24.24.0 on Linux passed 532 of 573 tests, with zero failures. Of the 41 skipped, 34 need the image addon (including 10 Office cases previously blocked at import), five need libgit2, one needs Darwin and one needs nas.localhost resolution. Check the macOS job separately. The desktop bundle smoke test aliases the desktop binding name to the included iOS JS shim outside the assembled directory. It does not test the iOS ABI. The isolated market test installs dshmarket 1.88.2 into a throwaway profile, enables it through pluginManager, checks the version from its HTTP endpoint and disables it again. Agent Bridge 1.1.0 still excludes DSH 0.3.

Signing, installation, on-device rendering and the old-to-new app upgrade and rollback remain independent acceptance checks. No modified app is distributed from the public repository.

## Fifteenth candidate (2026-12-15)

[Run 49522991046](https://github.com/xuye55743-hub/fish-pocket/actions/runs/49522991046) passed both Bot matrices before and after installing dshmarket. Each pass ran 573 tests with 533 passing, zero failures and 40 platform skips. Both assembled JavaScript trees passed the startup probe. The Darwin job checks all 40 separately and requires zero skips in the image, Office, root and Git suites.

An additional upgrade exercise caught a real chat regression. The Agent's initial tool list can precede the web provider's asynchronous readiness checks. Keep both declared web names in the chat allow-list and let the scoped registries continue to enforce availability. Test the declarations actually sent to a loopback streaming model as well as the persisted messages. The test checks that chat never offers a shell or write tools, and that turning off voice removes it from the next request.

Run `node engine/test/upgrade-03.mjs /path/to/baseline/engine` after installing both locked trees using Node 24. The baseline is ddc30480d943cf8fa5ba0afbaa0905fdcff78f03. The test uses only generated profile data, including a conversation, a deleted session, voice settings and a custom model. It stops the engine before copying the profile, checks upgrade and restart, then restores that snapshot at its original path for the baseline. Restoring an earlier snapshot also discards any subsequent changes. This does not validate in-place downgrades, iOS container replacement, signing, audio playback or a real web provider.

## Sixteenth candidate (2026-12-16)

The stable job of [run 49524751907](https://github.com/xuye55743-hub/fish-pocket/actions/runs/49524751907) passed twice with 533 passes and 40 platform skips. Migration passed. The alpha job timed out before reporting the worker shutdown tests. A local reproduction found a 150 ms grace timer could wake after 149 ms. Recheck the monotonic deadline and release the listener on timeout. Test workers now terminate even when an assertion fails.

The original model catalog call returned HTTP 404 under 0.3. Update the Swift callers and the two host consumers to use the models controller. Test both the retained deployment default and the per-session Mini App selection. Image generation 0.11.4 returned HTTP 503 for authenticated requests after the connection API change. Pin 0.13.0 and test authenticated and anonymous settings, subscription status and studio requests. These probes do not spend account credits.

[iOS run 49524751900](https://github.com/xuye55743-hub/fish-pocket/actions/runs/49524751900) failed because the simulator Python packages were missing. Fetch and verify both package sets in addition to Python itself, run the native suite on the Xcode runner, compile an unsigned device build and run the key-screen simulator probe. No signing, physical device or public downloads are part of this job.

## Seventeenth candidate (2026-12-16)

[Run 49642083599](https://github.com/xuye55743-hub/fish-pocket/actions/runs/49642083599) passed both Bot variants before and after dshmarket installation. Each run reported 534 passes, zero failures and 40 platform skips out of 574 tests. The profile migration and snapshot recovery passed. [The first Mac attempt](https://github.com/xuye55743-hub/fish-pocket/actions/runs/49642083556/attempts/1) expired in the queue without a runner. Run the Apple host tests independently on macOS 15 so they do not depend on an Xcode 27 slot. All four host suites still require zero skips.

The mainland Release build requires the content producer code supplied by the service operator. Follow scripts/run-device.sh for the mainland Debug device build, keeping the Release requirement intact. Verify the arm64 device executable, ZIP checksums, platform, app and extension identities, watch app, runtime frameworks, Python packages and embedded engine versions on the runner. Delete the temporary unsigned archive when the step exits. This does not cover signing or installation.

Additional Linux checks used disposable directories outside the checkout. The 14 Office cases passed using Poppler for the PDF operations. The five Git cases passed with the native Git code and libgit2 1.9.7 built for Linux, isolating the host system Git configuration for both sides of the comparison. Apple-specific behavior still requires the Mac tests.

Separately, dshmarket 1.88.3 activated, served its status and deactivated with both DS Bot 0.4.12 and 0.4.13. Agent Bridge 1.2.1 now passes the DSH version gate. With connector auto-start disabled in a temporary profile the local connections route returned HTTP 200 but reported ready=false and a bridge startup failure. MeshCall 0.5.1 expects a separate router executable and ships no iOS build. Keep the bridge out of the builtin set. The shipped Bot remains 0.4.12.

## Eighteenth candidate (2026-12-16)

[Run 49646807271](https://github.com/xuye55743-hub/fish-pocket/actions/runs/49646807271) passed the migration, both Bot variants and the community checks. Each of the four engine runs reported 534 passes, zero failures and 40 platform skips. [The Apple jobs](https://github.com/xuye55743-hub/fish-pocket/actions/runs/49646807197/attempts/1) were never assigned a runner. GitHub reported capacity constraints on macOS arm64. Use a standard Intel Mac for the native host suites and build the host libgit2 for that architecture. Both iOS slices remain arm64. The app still requires Xcode 27.2 on Apple silicon.
