"""Check the unsigned Fish Pocket device archive before removing the CI copy."""

import json
import plistlib
import sys
from pathlib import Path
from zipfile import ZipFile


ENGINE = Path(__file__).resolve().parents[1] / "engine"
APP = "Payload/DshIOS.app/"


def check(archive):
    with ZipFile(archive) as ipa:
        bad = ipa.testzip()
        if bad:
            raise ValueError(f"Bad ZIP checksum for {bad}")

        def require(path):
            info = ipa.getinfo(APP + path)
            if info.is_dir() or not info.file_size:
                raise ValueError(f"Empty file in IPA: {path}")
            return info

        def bundle(folder, platform):
            metadata = plistlib.loads(ipa.read(require(folder + "Info.plist")))
            if platform not in metadata["CFBundleSupportedPlatforms"]:
                raise ValueError(f"Expected {platform} in {folder}Info.plist")
            binary = require(folder + metadata["CFBundleExecutable"])
            if not (binary.external_attr >> 16) & 0o111:
                raise ValueError(f"Missing executable bit on {binary.filename}")
            return metadata["CFBundleIdentifier"]

        app_id = bundle("", "iPhoneOS")
        if app_id != "com.wsw.dsh-ios":
            raise ValueError(f"Unexpected app id {app_id}")
        for folder, platform in (
            ("PlugIns/DshLiveActivity.appex/", "iPhoneOS"),
            ("PlugIns/DshShare.appex/", "iPhoneOS"),
            ("Watch/DshWatch.app/", "WatchOS"),
        ):
            if not bundle(folder, platform).startswith(app_id + "."):
                raise ValueError(f"Wrong parent bundle for {folder}")
        for name in ("NodeMobile", "Python", "DshRoot", "FFmpeg"):
            require(f"Frameworks/{name}.framework/{name}")
        if not any(entry.filename.startswith(APP + "python/site-packages/") and entry.file_size
                   for entry in ipa.infolist()):
            raise ValueError("Missing Python packages")

        require("nodejs-project/main.mjs")
        deps = json.loads((ENGINE / "package.json").read_text())["dependencies"]
        pins = json.loads((ENGINE / "plugins/ios-host/pins.json").read_text())
        for name in ("@deepseek-ai/dsh", *pins):
            manifest = require(f"nodejs-project/node_modules/{name}/package.json")
            actual = json.loads(ipa.read(manifest))["version"]
            if actual != deps[name] or (name in pins and actual != pins[name]["version"]):
                raise ValueError(f"Unexpected {name} version {actual}")
            print(f"Verified {name} {actual}")
        print(f"Checked unsigned {app_id} package including watch app and extensions")


if __name__ == "__main__":
    check(sys.argv[1])
