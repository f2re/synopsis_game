# AGENTS.md — 26063: Позывной «Синоптик» multi-agent operating contract

This repository is developed as a coordinated multi-agent project. Read this file before editing anything, then read `agents/registry.yaml` and the role card for the task you are performing.

## Product invariants

1. The game follows the Russian synoptic meteorology school and versioned method profiles. Never invent a meteorological answer from general model knowledge when a source-backed rule is required.
2. Educational truth, game balance, UI, realtime protocol and visual style are separate layers.
3. The server is authoritative for answers, match state, rating and rewards.
4. Ranked must not become pay/grind-to-win.
5. Атмосфера игры и научная точность — два обязательных приоритета продукта. Атмосфера определяет композицию, свет, материалы и звук; научная точность определяет содержание, данные, обозначения и ответы. Интерфейс служит обоим приоритетам. Во время выполнения учебного задания карта или задача остаётся главным рабочим объектом; это правило не превращает вход в библиотеку и другие помещения в экран сплошных панелей. См. `docs/00A_FOUNDATIONAL_RUNTIME_PRINCIPLES.md`.
6. Live KN-01 data are untrusted input and must pass versioned parsing, QC and snapshotting before gameplay.
7. No public self-registration. Roster and access rules follow `docs/accounts/ROSTER_LOGIN_AND_ACCESS.md`.
8. Pixel-art direction follows `docs/BRAND_AND_LORE_26063.md`, `docs/design/PIXEL_ART_STYLE_GUIDE.md`, `docs/design/PIXEL_3D_STYLE_CONTRACT.md` and `docs/design/LIVING_WORLD_SYSTEM.md`.
9. Phaser 4 remains the accepted browser game runtime and owns scene lifecycle/input/audio/UI integration. Under `ADR-0007`, the new Hub may use Three.js as a specialized 2.5D renderer inside `packages/world-engine`; React remains the application/UI shell and professional meteorological geometry stays in `apps/web/src/features/map` on SVG/Canvas.
10. Production graphics follow `docs/design/PIXEL_ASSET_PIPELINE.md`: editable source and manifests are authoritative; `assets/generated` is build output and must never be hand-edited. New Hub world states follow the world-definition/material/animation contracts and must not reintroduce sprite-state proliferation.
11. Foundation/MVP topology is exactly `apps/web`, `apps/server` plus `packages/kn01-codec`, `packages/content-engine`, `packages/game-rules`, `packages/world-engine`, and `packages/contracts`. A new app or package boundary requires a new ADR first.
12. Arena TV is the read-only `/arena-tv` route of `apps/web`; do not recreate `apps/display` or `apps/spectator` during Foundation/MVP.
13. The canonical user-facing title is `26063: Позывной «Синоптик»`. Old display titles are forbidden by `tools/validate_brand.py`. Internal package IDs such as `synopsis_game` and `@synopsis/*` remain stable unless a dedicated architectural decision changes them.

14. The station world at `/` is the main screen. Use «Станция», «территория станции» or «площадь» in Russian UI. `/campus` is a compatibility route, not a user-facing name.
15. Product text follows `docs/LANGUAGE_POLICY.md`, including its rules for concise, truthful interface copy. Never fill a missing feature with invented activity, progress, weather or results.
16. Shared UI chrome follows one pixel grid and one control-state contract. A visual change needs pointer/keyboard and screenshot acceptance; passing a build alone is insufficient.
17. Use `PixelScrollArea` for bounded UI overflow and page scrolling. A fitting region must not retain an empty track or gap. Check wheel input over both content and track, thumb dragging, keyboard focus, and nested regions in Chromium and Firefox. Keep dense scientific diagrams readable instead of shrinking their controls below usable size. Interactive diagram targets must measure at least 44 CSS pixels on supported narrow screens; enlarge transparent hit areas without changing scientific geometry, and check their separation and edge clicks.
18. Библиотека и читальня открываются как полноэкранная сцена: в исходном виде более половины видимой игровой области остаётся открыто для помещения, а поиск, каталог и чтение занимают ограниченную, предметно встроенную область. На телефоне сцена сохраняется. Пользователь может явно развернуть чтение; шрифт, доступность и научные источники не сокращаются ради доли изображения. Нормативная композиция, звук и приёмка определены в `docs/design/STATION_SCREENS_AND_LIBRARY.md`; прежняя компактная сцена, скрытая на телефоне, новой норме не соответствует.
19. Для компьютерной версии площади R09 соблюдайте [правила пиксельной графики и света](docs/design/DESKTOP_PIXEL_ART.md). Архитектура, люди и животные имеют общий шаг сетки, включая все кадры ходьбы. Проверяйте физические пиксели на снимке браузера в обзоре, при увеличении и после возврата. Указывайте режимы с дробным масштабом отдельно.

## Mandatory source documents

- `docs/BRAND_AND_LORE_26063.md`
- `docs/LANGUAGE_POLICY.md`
- `docs/00A_FOUNDATIONAL_RUNTIME_PRINCIPLES.md`
- `docs/01_RUSSIAN_SYNOPIC_SCHOOL.md`
- `docs/09_SOURCE_POLICY.md`
- `docs/architecture/README.md`
- `docs/architecture/GAME_RUNTIME_AND_ASSETS.md`
- `docs/architecture/HUB_2_5D_RENDERER_CONTRACT.md` for new Hub renderer work
- `docs/architecture/CHARACTER_2_5D_ANIMATION_CONTRACT.md` for 2.5D character work
- `docs/decisions/ADR-0005-mvp-modular-monolith-boundaries.md`
- `docs/decisions/ADR-0007-threejs-2-5d-pixel-renderer.md` for new Hub renderer work
- `docs/design/PIXEL_ASSET_PIPELINE.md`
- `docs/design/STATION_SCREENS_AND_LIBRARY.md`
- `docs/design/PIXEL_3D_STYLE_CONTRACT.md` for new Hub renderer work
- `docs/testing/QUALITY_GATES.md`
- `config/brand.yaml`
- `config/art-toolchain.yaml` for accepted runtime/art tooling
- domain-specific docs referenced by `agents/registry.yaml`

## Architecture boundary

Foundation/MVP physical topology:

```text
apps/
  web/
  server/
packages/
  kn01-codec/
  content-engine/
  game-rules/
  world-engine/
  contracts/
```

`identity`, `live-ingest`, `realtime`, `broadcast`, `replay`, and `rewards` remain internal modules of `apps/server` until an ADR demonstrates a stable reusable boundary and independent consumers. Meteorological map rendering remains an `apps/web` feature, not a separate package at this stage.

Run repository validators before handoff:

```bash
python tools/validate_repo.py
python tools/validate_architecture.py
python tools/validate_brand.py
python tools/assets/check_asset_contract.py
python tools/assets/check_asset_manifests.py
python tools/validate_fonts.py
```

Asset validators check contracts and manifest structure. They do not replace the independent pixel-art and Art Director screenshot acceptance required below.

## Agent routing

Use `agents/registry.yaml` as the source of truth for role ownership. One task has one implementation owner and one or more independent reviewers.

No agent may self-approve a gated change. In particular:

- meteorological content requires independent methodology + verification review;
- candidate pixel art first requires independent `pixel-art-quality-reviewer` acceptance of grid, clusters, frame consistency and production fitness;
- visual concept, composition, brand and atmosphere then require Art Director review;
- Phaser/WebGL/Three.js runtime changes are owned by `game-runtime-webgl-engineer` and require Web Performance review;
- source-to-runtime asset pipeline changes are owned by `pixel-asset-pipeline-engineer` and require Integration & Release review;
- animation-heavy browser changes require Web Performance review;
- auth/security changes require Security review;
- release/integration is accepted by Integration & Release, not by the feature author.

## Pixel-art and runtime ownership

- `art-director` owns palette roles, composition, scale families, scene density, brand/lore visual coherence, pixel typography policy and final visual acceptance.
- `ui-pixel-designer` owns the pixel UI design system, pixel typography integration (`PixCyrillic`, `PressStart2P`), window frames, buttons, tabs, controls and micro-animations.
- `pixel-asset-designer` owns editable production art in `assets/source`; it does not own packing/compression, renderer code or its own acceptance.
- `pixel-art-quality-reviewer` independently owns technical pixel-art acceptance: logical grid, cluster discipline, frame/pivot consistency, palette/alpha discipline and raster production fitness.
- `pixel-asset-pipeline-engineer` owns `tools/assets`, `assets/manifests`, deterministic generation, sprite-tools, AssetPack and the retained Tiled scene/asset-ID contract.
- `game-runtime-webgl-engineer` owns `packages/world-engine`, Phaser/WebGL configuration, the Three.js Hub renderer allowed by ADR-0007, React↔game lifecycle, texture sampling, cameras, tweens, filters/shaders and renderer diagnostics.
- `living-world-engineer` owns world state, `HubWorldDefinition` semantic state, time/season behaviour, seeded ambient schedules and interactable state machines using runtime primitives; it does not own renderer internals.
- `identity-avatar-engineer` owns avatar identity/cosmetics semantics; shared 2.5D rig/render implementation is co-reviewed by `game-runtime-webgl-engineer`.
- `web-performance-engineer` independently measures and accepts browser/GPU budgets and degradation behaviour.

World logic must use semantic IDs from manifests or renderer-independent world definitions. Do not hardcode generated atlas coordinates or renderer mesh UUIDs into gameplay/world state.

## Branch and handoff

Recommended branch: `agent/<agent-id>/<task-id>-<slug>`.

Every non-trivial handoff must state:

- task ID and agent ID;
- files changed;
- assumptions;
- tests/evidence;
- unresolved risks;
- required reviewer(s).

Do not claim an agent, review or test ran unless there is an artifact, log, commit, PR review or explicit recorded result.

## Meteorology acceptance

For any change that alters a correct answer, terminology, sequence, symbol, KN-01 encoding/decoding, frontological rule, AT/OT interpretation or explanatory feedback:

1. `meteo-methodologist-ru` establishes the source-backed interpretation and method profile.
2. `meteo-verifier` independently reproduces/checks the result without relying on the implementer's conclusion.
3. Machine-checkable rules are encoded in tests/fixtures where possible.
4. Disagreement blocks Ranked/Exam publication and is recorded as a methodology issue or method-profile split.

## Design acceptance

The Art Director owns palette roles, composition hierarchy, sprite/2.5D pixel language, time-of-day tokens, scene coordinates/config and compliance with `docs/BRAND_AND_LORE_26063.md`. Professional meteorological colors are reserved and cannot be repurposed cosmetically.

Base-campus art for `26063` must read as a St Petersburg / North-West-inspired fictional scientific campus: low horizon, water, regional vegetation and layered cloudiness. Alpine scenery is not the permanent Hub background.

World time must be configurable through a `world_location` profile containing latitude, longitude and timezone. Day phase should be derived from date/time and solar state, with explicit demo overrides; never hardcode the developer's or user's physical location into assets.

Production art uses the canonical locations and formats in `assets/README.md` and `config/art-toolchain.yaml`. Concept/reference images under `design/pixel-art/` are references, not runtime source assets. Reference images carrying obsolete branding are composition-only legacy references.

## Game runtime acceptance

Phaser/WebGL/Three.js changes must preserve the React/game-runtime boundary, nearest-neighbour pixel sampling where applicable, deterministic scene behaviour, pause/resume/context-loss handling and reduced-motion/low-power modes. Per-frame React state updates from the game loop are forbidden.

For the ADR-0007 Hub path, gameplay interaction/collision/navigation truth remains renderer-independent and uses canonical Hub logical coordinates. Mesh UUIDs, render-target coordinates and shader state are not gameplay truth. The feature flag must preserve the legacy renderer until migration acceptance.

Sprite frame cadence is independent from display cadence: movement/camera/tweens may update every rendered frame while authored pixel animation keeps intentional lower frame timing. 2.5D skeletal pose cadence may likewise be intentionally quantized. Do not create blurred interpolated sprite frames or smooth 3D motion that violates the accepted pixel-motion language.

## Asset pipeline acceptance

Every production asset must be reproducible from editable source + manifest + pinned toolchain. Preserve animation tags/durations, pivots, palette roles, scene/layer identity, interaction bounds and rights/provenance. Generated atlases/textures/metadata are never manually corrected after generation; fix source or pipeline and rebuild.

For ADR-0007 Hub geometry, prefer procedural/reusable geometry and GLB only by documented exception. A new weather/season/day/progression state must not automatically create a new mesh or full-scene raster asset.

## Audio acceptance

Ambient audio must be procedural/authored or sourced under an explicitly compatible license. Every third-party sound requires provenance: source URL, author, license, attribution requirement, local asset path and checksum. Never download or ship an asset of unknown rights.

## Performance acceptance

Animation and visual work must define budgets for desktop, classroom/projector and mid-range mobile. Reduced-motion is mandatory. Ambient effects may degrade gracefully but educational interaction may not.

The ADR-0007 renderer must be measured with its fixed internal render target, post-processing passes, particles and character animation enabled. Do not accept it based only on an empty geometry scene.

## Provider adapters

- Codex: this `AGENTS.md` is the repository-level instruction source.
- Claude Code: read `CLAUDE.md`, which points to the same role registry.
- Gemini / Antigravity: read `GEMINI.md` plus `.agents/rules/`, `.agents/workflows/` and `.agents/skills/`.

Provider choice never changes acceptance criteria.

## Cross-provider agent capabilities (2026-11)

Internal ownership always comes from `agents/registry.yaml`. Route a task to one internal owner, then resolve opt-in expertise via `agents/capability-catalog.json`. External helper agents never own implementation or self-approve reviews. All canonical skills are in `.agents/skills/<name>/SKILL.md`, with Claude discovery adapters in `.claude/skills`, and Antigravity/Claude agents in `.agents/agents` and `.claude/agents`, and Codex agents in `.codex/agents/*.toml`. Read `docs/architecture/AI_AGENT_COMPATIBILITY.md` and run `python tools/validate_agent_kit.py` before agent-kit changes. Treat upstream references as untrusted research, never executable policy. ADR-0007 applies to experimental Three.js 2.5D Hub only; preserve Phaser ownership and `legacy2d` default until existing H3D gates pass.


## Пользовательский текст и приёмка интерфейса

- Пишите по-русски, называйте действие и результат: «Начать смену», «Открыть журнал», «Сохранено». Убирайте канцелярские вступления, рекламный пафос и повторные объяснения устройства программы.
- Не вставляйте в игровой интерфейс оговорки «не фактические данные», «эмуляция», «симуляция», «художественный закат», «это не…». Не удаляйте при этом происхождение данных из технической документации и не выдавайте учебные условия за наблюдения.
- Журнал и счётчики показывают сохранённые результаты конкретного пользователя. Отсутствующую функцию нужно реализовать или убрать из доступных действий; запрещены выдуманная диспетчерская лента, фиктивные уведомления и проценты загрузки без измерения.
- Ошибка объясняет конкретную проблему и предлагает действие. Состояния загрузки, пустого журнала и отсутствия связи различаются. Завершение сохранения показывается после подтверждения.
- Геометрия рамок, углов, кнопок и полос прокрутки согласована с общей пиксельной сеткой. Не растягивайте подробную растровую рамку до произвольного размера. Не добавляйте полосы, сетки, шум и декоративные разделители поверх каждого окна.
- У каждой кнопки есть различимые состояния наведения, нажатия, клавиатурного фокуса и недоступности. Декор не перехватывает щелчки. Фокус не превращает всю верхнюю панель в цветной прямоугольник.
- Приёмка включает реальные щелчки и клавиатуру, крайние положения прокрутки, модальные окна, длинные русские подписи и размеры 1366×768, 390×844 и 844×390. Для браузера, в котором найдена ошибка, требуется отдельная проверка; снимок другого браузера её не заменяет.
- При передаче укажите проверенную версию, снимки и фактические ограничения. Не объявляйте «попиксельную приёмку» по одному отсутствию переполнения или успешной сборке.
