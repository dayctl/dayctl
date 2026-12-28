# Third-party notices

dayctl application code is licensed under MIT; see [LICENSE](LICENSE). Third-party dependencies retain their own licenses and copyright notices. The complete notices shipped with each application are in `licenses/` inside its bundle: `LICENSE`, `node.txt`, `rust.html`, `MPL-SOURCES.md`, and this document.

Generate and validate the reports with `pnpm licenses:generate`. This checks the installed dependency reports, inspects the production frontend bundle, and uses the locked Apple target runtime graph while excluding Rust build-only and development dependencies. Local generation requires `cargo-deny 0.20.2` and `cargo-about 0.9.3`; both run offline after Cargo dependencies are fetched. `pnpm tauri build` runs this preparation automatically. `pnpm licenses:check:all` checks policy without generating resources.

The interface fonts Inter, Geist, IBM Plex Sans and JetBrains Mono come from their `@fontsource-variable` packages and are distributed under the SIL Open Font License 1.1. Their copyright notices and license texts are in `node.txt`.

The colors of the built-in themes come from open-source palettes whose attribution and license texts are in [Interface theme palettes](#interface-theme-palettes). `pnpm licenses:check` verifies that every palette source in `config/themes.json` is listed there.

MPL-2.0 crates included in the native dependency graph are listed with exact crates.io archive URLs and `Cargo.lock` SHA-256 values in [MPL-SOURCES.md](MPL-SOURCES.md). These are source references for the corresponding unmodified releases; recipients can obtain and verify each covered source archive there. SQLite's `libsqlite3-sys` bundled amalgamation is SQLite 3.54.1 and carries SQLite's public-domain blessing in its source header. The Rust report includes `ring`'s declared `Apache-2.0 AND ISC` license texts and bundled BoringSSL notices.

The npm package `react-remove-scroll-bar@2.3.8` omits a separate license file. The bundled MIT text and `SOURCE.txt` record that it was retrieved from upstream revision `8ca9ba5ea52de03308fe8ced94f7b159a44d28ff`; the published npm `gitHead` is `b3b1287aad81def2e2ae707274b74531b61ddbaf`, and an exact match between those revisions has not been established. The `@tauri-apps/plugin-updater@2.14.1` override selects MIT from `MIT OR Apache-2.0`, preserves the npm SPDX metadata, and records the upstream license file at immutable revision `128190689dbe59b59d344e01bf07b00862aa3791`.

## Service icons

The logos in `assets/providers` identify the service a calendar comes from. They are trademarks of their owners, are not covered by the dayctl license and do not imply endorsement. The license of an icon collection covers its files, not the trademarks they show.

| File                    | Owner                 | Obtained from                                             | Permission to distribute                                                                                                                                 |
| ----------------------- | --------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `google-calendar.svg`   | Google LLC            | [svgl](https://svgl.app), MIT                             | Unaltered product icons may identify the product under the [Google brand rules](https://about.google/brand-resource-center/guidance/apis)                |
| `microsoft-outlook.svg` | Microsoft Corporation | [svgl](https://svgl.app), MIT                             | Not obtained. Product icons need a license under the [Microsoft trademark rules](https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks)  |
| `icloud.svg`            | Apple Inc.            | [Dashboard Icons](https://dashboardicons.com), Apache-2.0 | Not obtained. Apple icons need a written license under the [Apple rules](https://www.apple.com/legal/intellectual-property/guidelinesfor3rdparties.html) |
| `fastmail.svg`          | Fastmail Pty Ltd      | Traced from an image, not official artwork                | Not obtained. The [Fastmail brand rules](https://www.fastmail.com/policies/brand-guidelines/) require approval and the original artwork                  |
| `nextcloud.svg`         | Nextcloud GmbH        | [Dashboard Icons](https://dashboardicons.com), Apache-2.0 | Not confirmed. See the [Nextcloud trademark rules](https://nextcloud.com/trademarks/)                                                                    |
| `radicale.svg`          | Radicale project      | [Dashboard Icons](https://dashboardicons.com), Apache-2.0 | Not confirmed. The [project](https://github.com/Kozea/Radicale) is licensed under GPL-3.0                                                                |

Only the width and height of `fastmail.svg` were replaced by a view box so that it scales. The other files are unchanged.

The remaining icons come from [Lucide](https://lucide.dev) under the ISC License, whose text is in `node.txt`.

## Interface theme palettes

The color values of the built-in themes in `config/themes.json` come from the following open-source palettes. Some values were mixed with their neighbors or adjusted toward black or white to reach WCAG AA contrast; the hue and the upstream swatch names are unchanged. Nord Light has no official upstream palette. It is built from the official Nord Snow Storm and Polar Night swatches. Default is the application's own palette.

| Theme                           | Source                                     | License    | Copyright                             |
| ------------------------------- | ------------------------------------------ | ---------- | ------------------------------------- |
| Dracula, Alucard                | <https://github.com/dracula/dracula-theme> | MIT        | Copyright (c) 2023 Dracula Theme      |
| Catppuccin Latte, Mocha         | <https://github.com/catppuccin/palette>    | MIT        | Copyright (c) 2021 Catppuccin         |
| Nord Dark, Nord Light           | <https://github.com/nordtheme/nord>        | MIT        | Copyright (c) 2016-present Sven Greb  |
| Gruvbox Light, Gruvbox Dark     | <https://github.com/morhetz/gruvbox>       | MIT        | Copyright (c) Pavel Pertsev (morhetz) |
| Solarized Light, Solarized Dark | <https://github.com/altercation/solarized> | MIT        | Copyright (c) 2011 Ethan Schoonover   |
| Tokyo Night Day, Tokyo Night    | <https://github.com/folke/tokyonight.nvim> | Apache-2.0 | folke                                 |

The Gruvbox repository declares the MIT/X11 license in its `README.md` and `package.json` but ships no license file. The Tokyo Night repository ships the unmodified Apache License 2.0 text without a copyright line.

### MIT License

The MIT-licensed palettes above are used under this text, with the copyright line from the table:

```text
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Apache License 2.0

The Tokyo Night palettes are used under the Apache License 2.0:

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright [yyyy] [name of copyright owner]

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```
