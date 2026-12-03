<div align="center">

# ShapeUp

**Real-Time 3D Haircut Experimentation**

[![Site](https://img.shields.io/badge/site-tryshapeup.cc-b5533c.svg)](https://tryshapeup.cc)
[![CI](https://github.com/EthanChen5291/ShapeUp/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/EthanChen5291/ShapeUp/actions/workflows/ci.yml)
[![Stack](https://img.shields.io/badge/stack-Next.js%20%C2%B7%20Convex%20%C2%B7%20three.js-black.svg)](#how-it-works)
[![Security](https://img.shields.io/badge/security-policy-lightgrey.svg)](.github/SECURITY.md)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

</div>

<p align="center">
  <img src="docs/media/tryon-turntable.gif" width="360" alt="One 3D head turning once around while it tries on 24 hairstyles in six colours">
</p>

## Overview

ShapeUp turns one selfie into a 3D Gaussian-splat model of your head, then lets you try on haircuts and spin the result around in the browser before you sit in the barber's chair.

Compared with traditional "snapshot" methods, the pipeline is 2-3x cheaper, avoids drift across views, and is up to 15x faster with prebaked styles: swapping a hairstyle onto your head takes under 120 ms.

## How it works

```
      CATALOG PREBAKE
    ┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
    │   STYLE PHOTOS   │     │   RECONSTRUCT    │     │  PIXEL-GAUSSIAN  │
    │                  │     │                  │     │       MAP        │
    │   house model    │     │  6 views w/ one  │     │                  │
    │   edited into    │ ──► │   Gaussian per   │ ──► │   Gaussian to    │
    │   every style    │     │      pixel       │     │   (view, row,    │
    │                  │     │                  │     │     column)      │
    └──────────────────┘     └──────────────────┘     └─────────┬────────┘
                                                                ▼
    ┌──────────────────┐     ┌──────────────────┐     ┌──────────────────┐
    │     CLEANUP      │     │ HAIR EXTRACTION  │     │ 2D SEGMENTATION  │
    │                  │     │                  │     │                  │
    │ clean ghost-face │     │    keep hair     │     │ SegFormer label  │
    │ and stray clumps │ ◄── │  Gaussians and   │ ◄── │     map over     │
    │                  │     │     quantize     │     │    Gaussians     │
    │                  │     │                  │     │                  │
    └─────────┬────────┘     └──────────────────┘     └──────────────────┘
              ▼
    ┌────────────────────────────────────────────────────────────────────┐
 ┌──┤  CATALOG             hair-only splats                              │
 │  └────────────────────────────────────────────────────────────────────┘
 │
 │    LIVE                per selfie, in the app
 │  ┌────────────────────────────────────────────────────────────────────┐
 │  │  CAPTURE             selfie upload / live scan                     │
 │  └─────────────────────────────────┬──────────────────────────────────┘
 │                                    ▼
 │  ┌────────────────────────────────────────────────────────────────────┐
 │  │  RECONSTRUCT         Gaussian-splat head on a GPU                  │
 │  └─────────────────────────────────┬──────────────────────────────────┘
 │                                    ▼
 │  ┌────────────────────────────────────────────────────────────────────┐
 │  │  TRY-ON BASE         close-cropped copy of the head                │
 │  └─────────────────────────────────┬──────────────────────────────────┘
 │                                    ▼
 │  ┌────────────────────────────────────────────────────────────────────┐
 └─►│  ALIGN AND MERGE     catalog hair fitted to your head              │
    └────────────────────────────────────────────────────────────────────┘
```

Our pipeline leverages Weijie Lyu's Facelift for 3D reconstruction, with Google's Gemini 3.1 Flash Image model (`gemini-3.1-flash-image-preview`) between edits to prepare valid blueprints equipped with necessary constraints for hair type and style. Manually, this takes ~18 seconds from request to reconstruction: ten seconds image generation, eight seconds 3D reconstruction. With our dynamic extraction, clean-up, and alignment pipelines, **we bring this down to less than 120 ms**.

On our deployed website (https://tryshapeup.cc), we require a Biometric Agreement so we can legally process a selfie and render it. We collect scans, but only for debugging purposes - these scans are automatically deleted if you were to revoke the Biometric Agreement. Lastly, for user convenience, we handle all inference free-of-charge, at the courtesy of AWS/Modal. 

We have uploaded this repository to share the process for anyone who isn't comfortable with data being collected but would love to experiment. Enjoy!

## Installation

```sh
npm install
cp .env.example .env.local   # then fill in the Clerk, Convex, S3, Stripe and worker values
```

Convex functions live in `convex/`; read `convex/_generated/ai/guidelines.md` before editing them.

## Quick start

```sh
npm run dev                  # http://localhost:3000
npm run facelift             # show or switch the reconstruction upstream (auto | oscar | modal)
```

## Quality checks

```sh
npm run typecheck && npm run lint && npm test   # definition of done
npm run test:e2e                                # Playwright flows
```

Current state on `main`: typecheck clean, 189 Vitest files with 1,469 tests passing (including seeded fuzz tests), 26 Playwright specs.

## Limitations

- If cloned, reconstruction requires an external GPU worker and its shared secret - without them the studio cannot create scans.
- Splat quality follows the input photo. Hats, heavy occlusion, and low light degrade the head model.
- Biometric data handling is described in [docs/compliance.md](docs/compliance.md); report issues per [SECURITY.md](.github/SECURITY.md).

## Repository

| Path | Contents |
|---|---|
| `src/app/` | App Router pages: studio, dashboard, barber flow, pricing, admin, dev-only labs, API routes |
| `src/components/` | UI by area, tests colocated: `landing/` (public pages), `dashboard/` (capture, settings), `studio/` (editor, try-ons, build handoff), `barber/` (card, booking), `scene/` (3D viewer), `shared/` (app shell, sign-up, pricing, providers) |
| `src/lib/` | Logic by area: `server/` (API-route-only: S3, auth, rate limits, reconstruction, hair edits), `splat/` (parsing, fitting, merging, workers), `studio/`, `landing/`, `barber/`, `analytics/`, `i18n/`; cross-cutting modules (site, theme, checkout) sit at the top |
| `src/data/`, `src/hooks/` | Catalog data and presets; shared React hooks |
| `convex/` | Backend functions, accounts, tokens, refunds |
| `server/` | GPU workers: the primary reconstruction worker (`modal_facelift.py`) and the hand-run secondary one |
| `scripts/` | Catalog prebake pipeline (`scripts/prebake-pipeline/`), prebake upload, media renders, upstream switcher, S3 CORS |
| `e2e/` | Playwright specs |
| `docs/` | Compliance, accessibility, mobile and observability notes; README media |

## Acknowledgements

Single-image head reconstruction builds on [FaceLift](https://github.com/weijielyu/FaceLift). Rendering uses [three.js](https://threejs.org) and [react-three-fiber](https://github.com/pmndrs/react-three-fiber); the stack is [Next.js](https://nextjs.org), [Convex](https://convex.dev), [Clerk](https://clerk.com). ShapeUp was first built at HackPrinceton as `shapeup-hackprinceton`.

## License

The code in this repository is released under the [MIT License](LICENSE). Third-party models and weights it calls, including FaceLift, are not part of this repository and keep their own licenses.
