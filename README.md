# DevSecOps Sample: SAST, SCA, Secrets & DAST in GitHub Actions

A small Node.js/Express API with a full security pipeline in `.github/workflows/devsecops.yml`.

## Pipeline

```
 push / PR / weekly / manual
          │
 ┌────────┼──────────────┬──────────────────┬──────────────────┐
 │ SECRETS              │ SAST             │ SCA              │
 │ Gitleaks (history)   │ SonarQube + QG   │ OWASP Dep-Check  │
 │ TruffleHog (verified)│ Trivy config/IaC │ Trivy fs + SBOM  │
 └────────┬─────────────┴──────────────────┴──────────────────┘
          │ (secrets must pass)
   Build image ──► Trivy image scan (vuln + secret + misconfig)
          │
   DAST: OWASP ZAP baseline (every run) / full active scan (main + weekly)
          │
   Security gate  ◄── make this the ONE required check in branch protection
```

| Category | Tool | Fails the build when | Output |
|---|---|---|---|
| Secrets | Gitleaks | any finding in git history | SARIF → Code scanning |
| Secrets | TruffleHog | verified/unknown live secret in new commits | job log |
| SAST | SonarQube / SonarQube Cloud | Quality Gate is red | Sonar dashboard + PR decoration |
| SAST (IaC) | Trivy `config` | HIGH/CRITICAL misconfig | SARIF |
| SCA | OWASP Dependency-Check | CVSS ≥ 7 | SARIF + HTML artifact |
| SCA | Trivy `fs` | fixable HIGH/CRITICAL CVE | SARIF + CycloneDX SBOM |
| Container | Trivy `image` | fixable HIGH/CRITICAL CVE, secret or misconfig | SARIF |
| DAST | OWASP ZAP baseline / full | any rule marked `FAIL` in `.zap/rules.tsv` | HTML/JSON/MD artifact |

## Setup

1. Push this repo to GitHub.
2. Add repository secrets (**Settings → Secrets and variables → Actions**):

   | Secret | Needed for | Notes |
   |---|---|---|
   | `SONAR_TOKEN` | SonarQube | Project or global analysis token |
   | `SONAR_HOST_URL` | SonarQube **Server** only | e.g. `https://sonar.company.com`. Leave unset for SonarQube Cloud and set `sonar.organization` in `sonar-project.properties` |
   | `NVD_API_KEY` | Dependency-Check | Free key from NVD; without it the NVD download is very slow |

3. Enable **Code scanning** (public repos have it free; private repos need GitHub Advanced Security / Code Security) so SARIF uploads show under **Security → Code scanning**.
4. In **branch protection** for `main`, require the `Security gate` check.
5. **Pin actions to commit SHAs** before production use (next section).

## Supply-chain hardening (do this)

In March 2026 attackers force-pushed credential-stealing code to most `aquasecurity/trivy-action` version tags (CVE-2026-33634). The same is possible for any tag-referenced action. To pin all actions:

```bash
# Option A: pinact
go install github.com/suzuki-shunsuke/pinact/cmd/pinact@latest
pinact run            # rewrites uses: owner/repo@vX -> @<sha> # vX

# Option B: StepSecurity "Secure Workflow" (web) or Renovate's helpers:pinGitHubActionDigests
```

Dependabot (`.github/dependabot.yml`) keeps the pinned SHAs updated. Also worth adding:
- `step-security/harden-runner` as the first step of each job (egress monitoring/blocking).
- Pin the base image in `Dockerfile` by digest.
- Pin the scanner images (`owasp/dependency-check`, `ghcr.io/gitleaks/gitleaks`) by digest.

## Config files

| File | Purpose |
|---|---|
| `sonar-project.properties` | Sonar project key, sources, tests, coverage path |
| `.gitleaks.toml` | Default rules + custom rule + allowlist |
| `.trivyignore` | Accepted Trivy CVEs (with expiry) |
| `dependency-check-suppression.xml` | Dependency-Check false positives (with expiry) |
| `.zap/rules.tsv` | ZAP rule IDs set to `IGNORE` / `WARN` / `FAIL` |
| `.github/dependabot.yml` | Updates actions, npm and Docker base image |

## Run locally

```bash
cd app && npm ci && npm run test:coverage && npm start   # http://localhost:3000

# Same scanners locally
docker run --rm -v "$PWD:/repo" ghcr.io/gitleaks/gitleaks:v8.28.0 git /repo --config /repo/.gitleaks.toml
docker run --rm -v "$PWD:/repo" trufflesecurity/trufflehog:latest git file:///repo --results=verified,unknown
trivy fs --scanners vuln,misconfig,secret --severity HIGH,CRITICAL .
docker build -t devsecops-sample . && trivy image devsecops-sample
docker run --rm -t --network host ghcr.io/zaproxy/zaproxy:stable zap-baseline.py -t http://localhost:3000
```

## Try breaking it (demo)

- **Secrets:** commit a file containing `acme_live_` followed by any 32 hex characters → Gitleaks custom rule fails.
- **SCA:** `npm i lodash@4.17.15` in `app/` → Trivy fs + Dependency-Check fail on known CVEs.
- **SAST:** add `eval(req.query.code)` to a route → Sonar flags a vulnerability; Quality Gate fails.
- **DAST:** remove `app.use(helmet())` → ZAP fails on missing CSP / X-Content-Type-Options headers.
