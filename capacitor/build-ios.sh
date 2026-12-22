#!/usr/bin/env bash
# Build the iOS app. Needs a Mac with Xcode.
#
# Usage:
#   ./build-ios.sh            # debug build for the simulator, no account needed
#   ./build-ios.sh archive    # signed release archive for TestFlight/App Store
#
# "archive" expects:
#   APPLE_TEAM_ID                       team ID of the Apple Developer account
#   IOS_PROFILE_App                     provisioning profile name of the app
#   IOS_PROFILE_EinsatzkarteWidgets     provisioning profile name of the widgets
#   IOS_VERSION, IOS_BUILD_NUMBER       version (1.2.3) and build number
# and the certificate "Apple Distribution" in the keychain. See docs/ios-app.md.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

BUILD_TYPE="${1:-simulator}"
PROJECT="ios/App/App.xcodeproj"
OUTPUT="ios/App/output"
DERIVED="ios/App/build/DerivedData"

FIREBASE_CONFIG="ios/App/App/GoogleService-Info.plist"
if [[ ! -f "$FIREBASE_CONFIG" ]]; then
  echo "$FIREBASE_CONFIG is missing. It is not in the repository, create it with:" >&2
  echo "  npx firebase-tools apps:sdkconfig IOS --project ffn-utils -o capacitor/$FIREBASE_CONFIG" >&2
  exit 1
fi

case "$BUILD_TYPE" in
  simulator)
    # Safari Web Inspector and console output only here, see capacitor.config.ts.
    export CAP_DIAGNOSTICS=1
    npx cap sync ios
    # Ad-hoc signing ("-") keeps the entitlements, the widgets need the app group.
    xcodebuild build \
      -project "$PROJECT" -scheme App -configuration Debug \
      -destination 'generic/platform=iOS Simulator' \
      -derivedDataPath "$DERIVED" \
      -skipPackagePluginValidation \
      ARCHS=arm64 CODE_SIGN_IDENTITY=- DEVELOPMENT_TEAM=
    APP="$DERIVED/Build/Products/Debug-iphonesimulator/App.app"
    echo ""
    echo "App built: $APP"
    echo "Install: xcrun simctl install booted \"$APP\" && xcrun simctl launch booted at.ffnd.einsatzkarte"
    ;;
  archive)
    : "${APPLE_TEAM_ID:?}" "${IOS_PROFILE_App:?}" "${IOS_PROFILE_EinsatzkarteWidgets:?}"
    : "${IOS_VERSION:?}" "${IOS_BUILD_NUMBER:?}"
    export CAP_DIAGNOSTICS=0
    npx cap sync ios
    xcodebuild archive \
      -project "$PROJECT" -scheme App -configuration Release \
      -destination 'generic/platform=iOS' \
      -derivedDataPath "$DERIVED" \
      -archivePath "$OUTPUT/App.xcarchive" \
      -skipPackagePluginValidation \
      CODE_SIGN_STYLE=Manual \
      CODE_SIGN_IDENTITY="Apple Distribution" \
      DEVELOPMENT_TEAM="$APPLE_TEAM_ID" \
      IOS_PROFILE_App="$IOS_PROFILE_App" \
      IOS_PROFILE_EinsatzkarteWidgets="$IOS_PROFILE_EinsatzkarteWidgets" \
      MARKETING_VERSION="$IOS_VERSION" \
      CURRENT_PROJECT_VERSION="$IOS_BUILD_NUMBER"

    OPTIONS="$OUTPUT/ExportOptions.plist"
    plutil -create xml1 "$OPTIONS"
    plutil -insert method -string app-store-connect "$OPTIONS"
    plutil -insert destination -string export "$OPTIONS"
    plutil -insert signingStyle -string manual "$OPTIONS"
    plutil -insert teamID -string "$APPLE_TEAM_ID" "$OPTIONS"
    plutil -insert provisioningProfiles -dictionary "$OPTIONS"
    plutil -insert 'provisioningProfiles.at\.ffnd\.einsatzkarte' -string "$IOS_PROFILE_App" "$OPTIONS"
    plutil -insert 'provisioningProfiles.at\.ffnd\.einsatzkarte\.widgets' \
      -string "$IOS_PROFILE_EinsatzkarteWidgets" "$OPTIONS"
    xcodebuild -exportArchive \
      -archivePath "$OUTPUT/App.xcarchive" \
      -exportOptionsPlist "$OPTIONS" \
      -exportPath "$OUTPUT"
    echo "IPA built: $OUTPUT/App.ipa"
    ;;
  *)
    echo "Unknown build type: $BUILD_TYPE (use 'simulator' or 'archive')" >&2
    exit 1
    ;;
esac
