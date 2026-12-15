# NIPRAS teacher motion provenance

## Imported motion

The source clips are by **Mesh2Motion contributors**. The [pinned animation directory](https://github.com/Mesh2Motion/mesh2motion-app/tree/342da14956893dab0d2a4687588c2ce09f423e01/static/assets/human/animations) contains the original GLBs. The [asset license](https://github.com/Mesh2Motion/mesh2motion-app/blob/342da14956893dab0d2a4687588c2ce09f423e01/LICENSE-CC0.MD) explicitly covers animations and rigs under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). This permits retargeting, commercial use and redistribution without mandatory attribution. The credit here preserves provenance. The repository's separate MIT software license applies to code. No Mesh2Motion code is needed to play the clips.

The project's existing `male.glb` and its enhanced derivative retain the terms of the supplied character. The motion license grants no rights to the teacher's likeness, model, textures or voice. The project owner should retain the original character and voice permissions.

Each downloaded GLB matched its Git blob at the pinned revision. Each contains one humanoid motion, 67 nodes and 198 transform channels. There are no meshes or facial weights in these animation files. The source armature runs through root, pelvis, three spine nodes, neck and head. The target retains its own rig. The rest pose is a calibration reference. Source GLBs stay in the ignored local directory. Only the generated motion data belongs in the web build.

| Source | Bytes | Seconds | SHA-256 |
| --- | ---: | ---: | --- |
| clapping.glb | 61608 | 1.458 | `4d603cf8b90b109950c82f73f11f00232c438670770a57a4ebb901a153319c5a` |
| head-nod.glb | 56680 | 0.792 | `8a44b309edc5c9371e10afa823caa48bfcb2d2cf4fe1faf98f036b429644a8d3` |
| idle-listening.glb | 60600 | 1.625 | `baf99e376c145322be3a4132603df41c9a125ec603df9f116beaca0011d20f81` |
| idle-subtle.glb | 60440 | 2.542 | `847e7940489504963800a04c5c25fdf29532b5f92064154c8a8cc87c74bdea30` |
| idle-talking.glb | 69116 | 3.625 | `d955f598b772c2de5832ed33178d7106e7f15251db1a0ca425626325fe6492c9` |
| rest-pose.glb | 56308 | 0.333 | `e1669b4f6dee30e2c0723a359b269661d85aaee46ebd20d696922d3c4c05d25a` |
| walk-relaxed.glb | 61260 | 1.375 | `3c4faf439c45d808865ecf62c0f6c273b1899d70a37d3df3752e51fb92040b40` |

## Reproduce the motion data

Run in PowerShell from the project root after installing project dependencies. The script reads the table above, downloads only those inputs, verifies every digest and then runs the local converter. Keep the source revision and checksums together when changing the clip selection.

```powershell
$ErrorActionPreference = 'Stop'
$revision = '342da14956893dab0d2a4687588c2ce09f423e01'
$base = "https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/$revision/static/assets/human/animations"
$directory = '.local/teacher-sources'
New-Item -ItemType Directory -Force -Path $directory | Out-Null
$rows = Get-Content docs/teacher-asset-licenses.md | Select-String '^\| ([a-z0-9-]+\.glb) \| \d+ \| [\d.]+ \| `([a-f0-9]{64})` \|$'
if (!$rows) { throw 'No motion inputs in manifest' }
foreach ($row in $rows) {
    $name = $row.Matches[0].Groups[1].Value
    $expected = $row.Matches[0].Groups[2].Value
    $path = Join-Path $directory $name
    if (!(Test-Path -LiteralPath $path)) {
        curl.exe -fsSL --retry 2 "$base/$name" -o $path
        if ($LASTEXITCODE) { throw "Download failed for $name" }
    }
    if ((Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ne $expected) {
        throw "Unexpected source bytes in $path"
    }
}
node scripts/retarget-teacher.mjs
if ($LASTEXITCODE) { throw 'Retargeting failed' }
```

## Candidate review

| Repository inspected at a fixed revision | Findings and decision |
| --- | --- |
| [Mesh2Motion/mesh2motion-app](https://github.com/Mesh2Motion/mesh2motion-app/tree/342da14956893dab0d2a4687588c2ce09f423e01) | Individual animation-only GLBs can be imported selectively. A single source skeleton supports all the chosen motions. |
| [Mesh2Motion/mesh2motion-assets](https://github.com/Mesh2Motion/mesh2motion-assets/tree/5f5b23426cca0de00093cd6ac81797cf95644278) | [CC0 source files](https://github.com/Mesh2Motion/mesh2motion-assets/tree/5f5b23426cca0de00093cd6ac81797cf95644278/rigs/human) include the Blender actions for gestures, idles and walking. Used the exported GLBs from the app for reproducibility. |
| [Kinemiq/free-game-animations](https://github.com/Kinemiq/free-game-animations/tree/647fcdbad15e19de4b05c384896deeae81061f83) | CC0 game motion released as bundles. The indexed source tree contains a README and license. No bundle or mannequin is shipped. |
| [NoLimitNexus/game-models](https://github.com/NoLimitNexus/game-models/tree/d188ebf93ceb3c4b95ba9bc6b1856cd1fd34915d) | [Kay Lousberg's KayKit motion license](https://raw.githubusercontent.com/NoLimitNexus/game-models/d188ebf93ceb3c4b95ba9bc6b1856cd1fd34915d/licenses/kaykit-character-animations.txt) covers the shared animations under CC0. The multi-clip packs use another skeleton. No assets selected. |
| [nirholas/three-ws-retarget](https://github.com/nirholas/three-ws-retarget/tree/98a93b0b223d5a8d7e71422bf87002be056af0d5) | Apache-2.0 retargeting software. Evaluated the mapping approach. No library code or runtime dependency imported. |
| [NafisRayan/Animate-Rigged-Humanoid-No-Blender](https://github.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender/tree/5821923af517ac5fdc82505faa92a0d575fc1b1a) | The [Quaternius Universal Animation Library Standard license file](https://raw.githubusercontent.com/NafisRayan/Animate-Rigged-Humanoid-No-Blender/5821923af517ac5fdc82505faa92a0d575fc1b1a/Universal%20Animation%20Library%5BStandard%5D/Universal%20Animation%20Library%5BStandard%5D/License.txt) declares CC0 for that package. No scripts, base characters or clips imported. |

The review also covered `greeting.glb`, `turn-left-90.glb`, `turn-right-90.glb`, `walk-formal.glb`, `walk.glb`. These local candidates have the same Mesh2Motion CC0 dedication and stay outside the production build.
