cask "yellowey" do
  version "0.1.8"
  sha256 "b868dc54167b0a81b9cb2fb9773a72be176713d23f9c0de7b5f9f6a00456395b"

  url "https://github.com/yllwey/yellowey/releases/download/v#{version}/yellowey_#{version}_universal.dmg"
  name "Yellowey"
  desc "Keyboard-first calendar and personal productivity workspace"
  homepage "https://github.com/yllwey/yellowey"

  livecheck do
    url :url
    strategy :github_latest
  end

  auto_updates true
  depends_on :macos

  app "yellowey.app"
end
