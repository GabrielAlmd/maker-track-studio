# Self-hosted Docker distribution

[Read in English](#english) · [Ler em português](#português)

## English

The image workflow builds AMD64 and ARM64 using Buildx
(native AMD64 and ARM64 build/test runners). The publisher copies the scanned
OCI archives without rebuilding. Publication occurs through the Desktop release workflow on version tags.
This guide describes the v1.2.0 source tree, including the shared offline Help Center and optional setup guidance. The [official stable release](https://github.com/GabrielAlmd/maker-track-studio/releases/latest)
lists the published image and pinned digest. Use deployment files from the same
release when installing a published image. See the
[v1.2.0 qualification record](RELEASE_READINESS_1.2.0.md) for reviewed evidence and the v1.1.0 upgrade baseline.

### Installation

Use a compatible Linux Docker engine with Compose v2, including Linux containers
on supported Docker Desktop hosts. ARMv7 is unsupported. Start with 2 GiB RAM on
a 64-bit Pi and reliable SSD storage; allow more memory for imports and builds.
Mini-PC/NAS installations should provision at least the same resources. Avoid
network filesystems for SQLite. No Go/Node installation is needed for image pulls.

Copy `deployments/self-hosted/compose.yml`, `setup-secrets.sh`,
`reset-password.sh` and `.env.example` into a private
installation directory; copy the latter to `.env`. Set an actually published
explicit version, the host LAN IPv4 address and an HTTPS origin matching the configured port (8443 by default).
Optional digest pin: `MAKER_TRACK_VERSION=vX.Y.Z@sha256:<manifest-digest>`.
The placeholder version deliberately cannot install an unqualified release.

Generate `proxy.key` and `auth.htpasswd` with `sh setup-secrets.sh`.
First export `MAKER_TRACK_IMAGE` with the same published image version/digest
selected in Compose, for example
`export MAKER_TRACK_IMAGE=ghcr.io/gabrielalmd/maker-track-studio:vX.Y.Z`.
The image helper hashes the prompted password with bcrypt. Docker must be running.
Setup refuses existing credentials. Use the same variable for password reset.
Never put credentials in `.env`, image layers, command arguments or Git. For
manual setup and credential rotation, see [LAN security](LAN_SECURITY.md).

Configure local DNS (router DNS or client hosts entries) for the chosen name;
using the LAN IP directly also works. mDNS names require host-side mDNS support
and are not provided by the container. The TLS helper issues a local certificate without
public Internet access. After startup, copy only its root certificate:

```sh
docker compose pull
docker compose up -d --no-build
docker compose cp studio:/data/tls/root.crt ./maker-track-root.crt
docker compose ps
```

Verify the certificate fingerprint on the server, then install it in each
client's trusted root store. Never distribute the CA private key. Open the exact
configured origin and authenticate using the generated shared login.

Publish only the configured HTTPS port (8443 by default). The API uses loopback inside the container, without a host
port mapping. Bind to a dedicated LAN IP and restrict Docker-forwarded traffic
using the host's Docker-aware firewall (ordinary UFW input rules may not cover
published ports). Allow only trusted subnets, deny guest networks and WAN on IPv4
and IPv6, and disable router port forwarding/UPnP. Authentication alone does not
make Internet exposure supported. Docker Desktop must be configured to start its
engine at login/reboot; Linux hosts must enable the Docker service.

### Storage and lifecycle

Desktop and the server use the shared SQLite models and ZIP backup/import
implementation. Transfer data with an exported backup and the receiving app's
import workflow; retain the original installation and backup until verification.
There is no automatic Desktop/server synchronization. Never open a live Desktop
database from a server container. Version compatibility still requires the
release's disposable backup/import checks before declaring it qualified.

Named volumes hold SQLite, diagnostics, scheduled ZIP backups, and private TLS CA and certificates.
The image initializes their ownership for UID 10001. Host mounts must be created
with that ownership and private permissions before startup. One installation owns
one database. Never run two containers against the same workspace volume.

The supervisor forwards shutdown to both services; Compose allows 30 seconds
for the API's 10-second drain. Either service exiting restarts the container.
Health probes exercise authenticated API readiness and verify the TLS proxy denies
anonymous access. The local proxy probe skips CA verification solely inside the
container; clients must verify TLS. Docker logs rotate at 3 x 10 MiB; application
diagnostics use their existing rotation. Daily backups default to 03:00 UTC and
14 retained archives. Copy backups off-host regularly; a volume is not protection
against disk failure. See [SQLite recovery](SQLITE_RECOVERY.md).

Before upgrading, export a ZIP backup through the UI, retain it off-host and
record the current version/digest. Stop the app and make a cold copy of all named
volumes, including CA storage, using your volume backup tooling. Change the
version in `.env`, then run `docker compose pull` and `docker compose up -d
--no-build`. Do not delete volumes. Verify readiness, data and a backup export.
For rollback, stop the app and preserve the upgraded volumes separately.
Restore the pre-upgrade volume copies and previous pinned version, then start
again. Never assume an older binary can open a newer schema.

`docker compose down` uninstalls containers while preserving data. Do **not** use
`down -v` unless intentionally destroying the installation. To relocate, stop the
source, transfer cold volume copies and protected credentials to the new host,
restore ownership and the same version, update LAN IP/DNS and start. SQLite and
ZIP backups are portable between AMD64 and ARM64. Retaining CA storage preserves
client trust; changing hostname still requires a matching configured origin.

For source builds, clone the release repository, enter
`deployments/self-hosted`, configure credentials/environment as above and run
`docker compose build --pull` followed by `docker compose up -d --no-build`.
Build requirements are contained in multi-stage images. BuildKit runs Node on
the builder platform and Go/CGO on the target platform (native or emulated).

### Required release evidence

On both AMD64 and ARM64 hosts, record host/engine versions, image digest and
whether execution is native or QEMU. Use the identical Compose file and temporary
data only. Inspect the published manifest with `docker buildx imagetools inspect`
and confirm both platforms. Then verify:

- Healthy startup, anonymous UI/API denial, trusted TLS and authorized browser CRUD.
- Reports/exports, backup restore and optional Sales & Orders from a second LAN client.
- Host port 8080 inaccessible; foreign/missing Origin writes denied; guest LAN denied.
- Record survival after `down`/`up`, engine reboot and tagged upgrade.
- Clean shutdown, backup relocation, cross-architecture restore and rollback from
  pre-upgrade volume copies.

The workflow builds and scans each platform before running Compose smoke tests
on the native AMD64 and ARM64 runners. The smoke tests cover TLS trust,
anonymous denial, authenticated record creation, backup export and restore,
shutdown and restart. Promotion and stable publication also require an upgrade
and cold-volume rollback on each architecture. Broader browser and physical LAN
checks remain part of release qualification. Deployment to physical devices is
manual.

### Release qualification

Pull requests and manual builds validate both target architectures with read-only
permissions. Required qualification in the upstream repository uses the workflow's
read-only token to pull from GHCR. Only authorized stable-tag pushes in the
upstream repository enter the container publishing job. Published images request BuildKit provenance
and SBOM attestations; CI checks the combined manifest for AMD64 and ARM64 and
retains the manifest and immutable image reference as release evidence. Buildx
uses GitHub Actions caches for both paths.

For each release record the required CI runtime results for both architectures,
compatibility evidence, browser coverage and physical target-device results or
explicit maintainer dispositions. Confirmed unaddressed critical or high-risk
security findings block publication.

When reporting an installation problem, include the application version and
image digest, Desktop or Self-Hosted target, OS and CPU architecture, Docker and
Compose versions where applicable, native versus emulated execution, reproduction
steps, expected/actual results, and sanitized logs. Never attach credentials,
private CA keys, real databases or backups. State whether persistence, restart,
backup export/import and access from a second LAN device were verified.

### Running execution checks

The `Desktop CI and Release` workflow calls `Self-hosted native validation` for
relevant pull requests into `develop`/`main` and version tags. Validation can also
be started manually with **Run workflow**, which runs quality/security checks
once alongside the native matrix. With required upgrade and candidate OCI
retention enabled, the manual run also retains both verified archives for
seven days. Its matrix uses native
`ubuntu-24.04` (AMD64) and `ubuntu-24.04-arm` (ARM64) runners; see
[GitHub runner platforms](https://docs.github.com/en/actions/reference/runners/github-hosted-runners).
These jobs create disposable Compose projects, databases and credentials.
Each native job uploads a `self-hosted-runtime-*` artifact with phase logs and
results once Compose runs. Required runs also retain
`self-hosted-qualification-amd64` and `self-hosted-qualification-arm64` for 14 days.

Promotions into `main` and stable tags require upgrade qualification. To
qualify a branch before promotion, manually run **Self-hosted native validation**
with **Require native release qualification against the previous stable release**
enabled. Feature PRs, desktop preview tags and ordinary manual runs can run
smoke tests without a baseline. Their results then say `upgrade_rollback=NOT_EXECUTED`.
To test an optional baseline, use `baseline-image` on manual dispatch or
`SELF_HOSTED_BASELINE_IMAGE` on optional workflow runs. The value must be an
official versioned GHCR reference with an explicit digest.

The workflow pins the published v1.0.1 image for v1.1.0 and the published
v1.1.0 image for v1.2.0. Manual candidate archive retention for v1.2.0 requires
`require-upgrade` and the explicit v1.1.0 digest reference
`ghcr.io/gabrielalmd/maker-track-studio:v1.1.0@sha256:9486d8a60237cfa9b869c412d97ee51f1561df76f889703d3852af1369a74e4e`.
For subsequent releases it reads the immutable reference from
`self-hosted-image.txt` on the latest published stable release in the official
repository. That release's version must precede the candidate. A missing
published reference, invalid digest, missing platform, identical candidate or
unpullable image fails required qualification. Restore access to the exact
published artifacts before rerunning a blocked check.

The smoke script creates a fixture using the baseline, verifies backup export
and restore, stops the application and archives workspace, diagnostics, backups
and TLS volumes. It starts the candidate on the same volumes and checks the
historical record and baseline TLS trust. It adds a record, verifies it after a
restart, and restores a candidate backup into a fresh Compose project. It
then restores the cold snapshot, starts the baseline, and verifies that the
original data and CA are present and that the candidate write is gone. It
checks SQLite integrity on the stopped workspaces.

The qualification JSON records the checkout SHA, Actions run and attempt,
platform, candidate OCI archive SHA-256, and the platform manifest, config
digest and Docker image ID for each image. It also records the baseline's
official immutable reference.
The gate reads both artifacts and requires `compose_smoke=PASSED`,
`upgrade_rollback=PASSED` and positive results for the upgrade, candidate
restart, relocated restore and rollback. Stable publication verifies the
qualified archives before pushing and verifies both published platform digests
against the evidence. Rerun all jobs if a new attempt needs qualification
evidence. Results from older runs or attempts cannot qualify a release.

Tagged Desktop releases complete shared preflight first, then run browser,
container and native Desktop checks in parallel. Stable tags publish the scanned
images after validation. Preview tags publish Desktop packages only. See [CI execution policy](CI.md) for artifact
reuse, cancellation and runner allocation.
A stable release includes `self-hosted-image.txt` with the pinned image reference,
`self-hosted-execution-evidence.tar.gz` with manifest and per-platform results,
and `SHA256SUMS` covering the archives and installers. No tag or image is
published by a pull request or a manual validation run.

### Dependency security gate

Both publication paths require the [dependency security checks](DEPENDENCY_SECURITY.md).
These cover native Go targets, the npm lockfile and the final AMD64/ARM64 images.
Image reports and immutable OCI archive checksums accompany release evidence;
the publisher transfers the scanned archives without rebuilding. HIGH/CRITICAL
image findings and scanner errors block publication, including unfixed findings.
Consult the final-image report for each build before treating it as release ready.

### Proxy distribution

The runtime uses Nginx from Alpine and the TLS helper built from the API module.
This distribution targets new installations. Existing Caddy credentials and
volumes are not migrated. Final-image HIGH/CRITICAL gates remain enabled.

### Local certificate lifecycle

A private ECDSA P-256 CA lasts ten years; server certificates last 90 days.
The helper checks at startup and every 12 hours, renewing with 30 days remaining
or when the hostname/IP changes, then reloads Nginx. The trusted CA persists in
the tls-data volume. Back up this entire volume securely alongside database
volumes. Only root.crt should be distributed to clients.

Invalid, incomplete or near-expiry CA state fails startup. For manual CA
replacement, stop the service, retain an encrypted copy of the TLS volume,
replace that volume with an empty one and start the service. Verify and install
the new root certificate on every client. Never delete the workspace volume.
Restore an earlier TLS volume only if its CA remains valid.

## Português

O workflow de imagens gera AMD64 e ARM64 com Buildx, usando runners nativos para a compilação e os testes. A publicação copia os arquivos OCI já analisados, sem os recompilar. O workflow de lançamento Desktop publica as imagens a partir de tags de versão.

Este guia descreve o código da versão v1.2.0, incluindo o Centro de Ajuda offline comum e a configuração guiada opcional. A [versão estável oficial](https://github.com/GabrielAlmd/maker-track-studio/releases/latest) indica a imagem publicada e o digest fixado. Usa os ficheiros de instalação da mesma versão que a imagem. Consulta o [registo de qualificação da v1.2.0](RELEASE_READINESS_1.2.0.md) para conhecer a evidência revista e a versão v1.1.0 usada como base de atualização.

### Instalação

Usa um motor Docker compatível em Linux com Compose v2, incluindo contentores Linux em sistemas suportados pelo Docker Desktop. ARMv7 fica fora dos requisitos suportados. Num Pi de 64 bits, começa com 2 GiB de RAM e armazenamento SSD fiável. Reserva mais memória para importações e compilações. Mini-PCs e NAS devem disponibilizar recursos pelo menos equivalentes. Evita sistemas de ficheiros de rede para o SQLite. O descarregamento de imagens dispensa Go e Node.

Copia `deployments/self-hosted/compose.yml`, `setup-secrets.sh`, `reset-password.sh` e `.env.example` para uma pasta privada de instalação. Copia `.env.example` para `.env`. Indica uma versão explicitamente publicada, o IPv4 do servidor na LAN e uma origem HTTPS com a porta configurada (8443 por defeito). Para fixar também o digest, usa `MAKER_TRACK_VERSION=vX.Y.Z@sha256:<manifest-digest>`. O valor de exemplo impede a instalação de uma versão por qualificar.

Gera `proxy.key` e `auth.htpasswd` com `sh setup-secrets.sh`. Antes de executar, exporta `MAKER_TRACK_IMAGE` com a mesma versão ou digest publicado que escolheste no Compose, por exemplo `export MAKER_TRACK_IMAGE=ghcr.io/gabrielalmd/maker-track-studio:vX.Y.Z`. Com o Docker em execução, o assistente da imagem aplica bcrypt à palavra-passe introduzida no pedido interativo. O processo recusa substituir credenciais existentes. Usa a mesma variável para repor a palavra-passe. Mantém as credenciais fora de `.env`, das camadas da imagem, dos argumentos de comandos e do Git. Consulta [segurança na LAN](LAN_SECURITY.md) para configuração manual e rotação de credenciais.

Configura o DNS local no router ou no ficheiro de hosts dos clientes para o nome escolhido. Também podes usar o IP da LAN diretamente. Os nomes mDNS dependem do suporte do servidor e dos clientes. O assistente TLS emite um certificado local sem acesso público à Internet. Após iniciar, copia apenas o certificado raiz:

```sh
docker compose pull
docker compose up -d --no-build
docker compose cp studio:/data/tls/root.crt ./maker-track-root.crt
docker compose ps
```

Confirma a impressão digital do certificado no servidor e instala-o no repositório de confiança de cada cliente. Mantém privada a chave da CA. Abre a origem configurada exata e autentica-te com as credenciais comuns geradas.

Publica apenas a porta HTTPS configurada, 8443 por defeito. A API usa loopback dentro do contentor e fica sem mapeamento de porta no servidor. Associa o serviço a um IP dedicado da LAN e restringe o tráfego encaminhado pelo Docker com a firewall que o suporta. Regras UFW comuns para tráfego de entrada podem não abranger as portas publicadas. Autoriza apenas sub-redes de confiança, bloqueia redes de convidados e WAN em IPv4 e IPv6 e desativa o redirecionamento de portas e UPnP no router. A distribuição é suportada em LAN. No Docker Desktop, configura o motor para arrancar com a sessão ou no arranque. Em Linux, ativa o serviço do Docker.

### Armazenamento e ciclo de vida

Desktop e servidor partilham os modelos SQLite e o mecanismo de exportação e importação ZIP. Para mover um espaço de trabalho, exporta uma cópia e importa-a na aplicação de destino. Conserva a instalação e a cópia originais até verificar o resultado. A transferência é manual. Mantém bases Desktop ativas fora dos contentores de servidor. A compatibilidade depende da aprovação dos testes descartáveis de cópia e restauro da versão.

Os volumes nomeados guardam SQLite, diagnóstico, cópias ZIP agendadas, CA TLS privada e certificados. A imagem inicializa-os com UID 10001. Antes de arrancar, garante proprietário e permissões privadas nas montagens do servidor. Cada instalação usa volumes de trabalho próprios.

O supervisor encaminha o encerramento para os dois serviços. O Compose permite 30 segundos, incluindo os 10 segundos de espera de encerramento da API. Se um serviço terminar, a instalação reinicia. As verificações confirmam a disponibilidade autenticada da API e a recusa de acesso anónimo pelo proxy TLS. Só a sonda local do proxy dispensa a verificação da CA. Os clientes têm de validar TLS. Os logs Docker rodam em três ficheiros de 10 MiB. O diagnóstico da aplicação segue as regras próprias. Por defeito, as cópias diárias começam às 03:00 UTC e são retidos 14 arquivos. Copia regularmente as cópias para fora do servidor para sobreviver a falhas de disco.

Antes de atualizar, exporta um ZIP na interface, guarda-o fora do servidor e regista a versão e o digest atuais. Para a aplicação e faz uma cópia a frio de todos os volumes, incluindo certificados e CA. Atualiza a versão em `.env` e corre `docker compose pull` e `docker compose up -d --no-build`, preservando os volumes. Verifica a disponibilidade, os dados e uma nova exportação. Para reverter, para a aplicação, guarda separadamente os volumes atualizados, repõe os volumes anteriores e a versão anteriormente fixada e volta a arrancar. O esquema mais recente pode ser incompatível com o binário anterior.

`docker compose down` remove os contentores e conserva os dados. `down -v` destina-se a uma eliminação intencional da instalação. Para mudar de servidor, para a origem, transfere as cópias a frio dos volumes e as credenciais protegidas, repõe o proprietário e a mesma versão, atualiza IP e DNS da LAN e arranca. SQLite e as cópias ZIP são portáteis entre AMD64 e ARM64. Conservar o volume da CA preserva a confiança dos clientes. Uma mudança de nome continua a exigir uma origem configurada correspondente.

Para compilar a partir do código, clona o repositório da versão, entra em `deployments/self-hosted`, configura credenciais e ambiente como acima e corre `docker compose build --pull` seguido de `docker compose up -d --no-build`. As imagens multietapa contêm os requisitos. O BuildKit executa Node na plataforma de compilação e Go/CGO na plataforma de destino, nativa ou emulada.

### Evidência exigida para lançamento

Em servidores AMD64 e ARM64, regista as versões do sistema e do motor, o digest e se a execução é nativa ou em QEMU. Usa o mesmo ficheiro Compose e apenas dados temporários. Inspeciona o manifesto publicado com `docker buildx imagetools inspect` e confirma ambas as plataformas. Verifica:

- Arranque saudável, bloqueio anónimo de UI e API, TLS de confiança e operações autorizadas no navegador.
- Relatórios, exportações, restauro e Vendas e Encomendas opcionais a partir de outro cliente da LAN.
- Porta 8080 do servidor inacessível, recusa de escritas com origem externa ou ausente e bloqueio da rede de convidados.
- Persistência dos registos após `down` e `up`, reinício do motor e atualização para uma versão com tag.
- Paragem correta, mudança de servidor através de cópia, restauro entre arquiteturas e reversão a partir de cópias a frio anteriores à atualização.

O workflow compila e analisa cada plataforma antes dos testes rápidos Compose nos runners nativos AMD64 e ARM64. Estes testes cobrem confiança TLS, recusa anónima, criação autenticada de registos, exportação, restauro, paragem e reinício. A promoção e publicação estável exigem também atualização e reversão por volume a frio nas duas arquiteturas. Os testes de navegador mais amplos e a LAN física fazem parte da qualificação. A instalação em dispositivos físicos é manual.

### Qualificação do lançamento

Os pull requests e as compilações manuais validam as duas arquiteturas com permissões de leitura. A qualificação obrigatória no repositório oficial usa o token de leitura do workflow para descarregar do GHCR. Só tags estáveis autorizadas no repositório oficial entram na publicação do contentor. As imagens publicadas pedem atestados de proveniência BuildKit e SBOM. A CI verifica o manifesto conjunto AMD64 e ARM64 e retém o manifesto e a referência imutável como evidência. O Buildx usa caches do GitHub Actions nos dois percursos.

Em cada versão, regista a execução obrigatória da CI nas duas arquiteturas, a evidência de compatibilidade, os testes de navegador e os resultados em dispositivos físicos ou as decisões explícitas dos responsáveis. Falhas de segurança críticas ou de risco elevado confirmadas e por resolver bloqueiam a publicação.

Num problema de instalação, inclui versão e digest, distribuição Desktop ou Self-Hosted, sistema e arquitetura, versões do Docker e do Compose quando aplicável, execução nativa ou emulada, passos de reprodução, resultado esperado e observado e logs sanitizados. Mantém credenciais, chaves privadas da CA, bases reais e cópias fora do relatório. Indica se verificaste persistência, reinício, exportação e importação e acesso a partir de outro dispositivo na LAN.

### Executar verificações de qualificação

O workflow `Desktop CI and Release` chama `Self-hosted native validation` em pull requests relevantes para `develop` e `main`, bem como em tags de versão. Também podes usar **Run workflow** para correr uma vez as verificações de qualidade e segurança com a matriz nativa. Com a atualização obrigatória e a retenção dos arquivos OCI do candidato ativadas, a execução manual conserva os dois arquivos verificados durante sete dias. A matriz usa runners nativos `ubuntu-24.04` (AMD64) e `ubuntu-24.04-arm` (ARM64). Consulta as [plataformas dos runners do GitHub](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). Os jobs criam projetos Compose, bases e credenciais descartáveis. Cada job nativo envia um artefacto `self-hosted-runtime-*` com os logs e resultados das fases após correr o Compose. As execuções obrigatórias retêm também `self-hosted-qualification-amd64` e `self-hosted-qualification-arm64` durante 14 dias.

A promoção para `main` e as tags estáveis exigem qualificação de atualização. Para qualificar um ramo antes da promoção, corre manualmente **Self-hosted native validation** com **Require native release qualification against the previous stable release** ativo. Pull requests de funcionalidade, tags Desktop de pré-visualização e execuções manuais comuns podem correr testes rápidos sem versão de base. Nesse caso, o resultado indica `upgrade_rollback=NOT_EXECUTED`. Para testar uma base opcional, usa `baseline-image` no arranque manual ou `SELF_HOSTED_BASELINE_IMAGE` em execuções opcionais. Indica uma referência GHCR oficial com versão e digest explícito.

O workflow fixa a imagem publicada v1.0.1 para qualificar v1.1.0 e a imagem publicada v1.1.0 para qualificar v1.2.0. Reter manualmente os arquivos candidatos de v1.2.0 exige `require-upgrade` e a referência explícita da v1.1.0 `ghcr.io/gabrielalmd/maker-track-studio:v1.1.0@sha256:9486d8a60237cfa9b869c412d97ee51f1561df76f889703d3852af1369a74e4e`. Para versões posteriores, lê a referência imutável de `self-hosted-image.txt` na versão estável mais recente do repositório oficial. Essa versão tem de preceder a candidata. A qualificação falha se faltar a referência publicada ou uma plataforma, se o digest for inválido ou se a imagem for igual à candidata ou estiver inacessível. Restabelece o acesso aos artefactos publicados exatos antes de repetir.

O teste rápido cria dados de ensaio na versão de base, verifica exportação e restauro, para a aplicação e arquiva os volumes de trabalho, diagnóstico, cópias e TLS. Arranca o candidato nos mesmos volumes e confirma o registo histórico e a confiança TLS anterior. Acrescenta um registo, verifica-o após reiniciar e restaura uma cópia da versão candidata num projeto Compose novo. Por fim, repõe o instantâneo a frio, arranca a versão de base e verifica os dados originais, a CA e a ausência do registo criado pelo candidato. Verifica a integridade SQLite dos espaços parados.

O JSON de qualificação regista o SHA do checkout, a execução e tentativa de Actions, a plataforma, o SHA-256 do arquivo OCI candidato e o manifesto da plataforma, digest de configuração e ID Docker da imagem. Inclui também a referência oficial imutável da base. A verificação lê os dois artefactos e exige `compose_smoke=PASSED`, `upgrade_rollback=PASSED` e sucesso na atualização, reinício do candidato, restauro noutro projeto e reversão. A publicação estável valida os arquivos antes do envio e compara os digests publicados das duas plataformas com a evidência. Se uma nova tentativa precisar de evidência, repete todos os jobs. Resultados de execuções ou tentativas anteriores ficam fora da qualificação.

Versões Desktop com tag concluem primeiro as verificações iniciais partilhadas e depois correm em paralelo as verificações de navegador, contentor e Desktop nativo. Tags estáveis publicam imagens analisadas após a validação. Tags de pré-visualização publicam apenas pacotes Desktop. Consulta a [política de execução da CI](CI.md) para reutilização de artefactos, cancelamentos e alocação de runners. A versão estável inclui `self-hosted-image.txt` com a referência fixada, `self-hosted-execution-evidence.tar.gz` com manifesto e resultados por plataforma e `SHA256SUMS` dos arquivos e instaladores. Pull requests e validações manuais não publicam tags nem imagens.

### Verificação de segurança das dependências

Os dois percursos de publicação exigem as [verificações de segurança das dependências](DEPENDENCY_SECURITY.md). Cobrem os alvos Go nativos, o lockfile npm e as imagens finais AMD64 e ARM64. Os relatórios das imagens e as somas de verificação OCI imutáveis acompanham a evidência. A publicação transfere os arquivos analisados sem nova compilação. Falhas HIGH ou CRITICAL e erros do scanner bloqueiam a publicação, incluindo falhas ainda sem correção disponível. Consulta o relatório da imagem final antes de considerar a compilação pronta para lançamento.

### Distribuição do proxy

O serviço usa Nginx do Alpine e o assistente TLS compilado a partir do módulo API. A distribuição destina-se a instalações novas. Volumes e credenciais Caddy existentes ficam fora da migração. As verificações HIGH e CRITICAL da imagem final continuam ativas.

### Ciclo de vida dos certificados locais

A CA privada ECDSA P-256 dura dez anos. Os certificados de servidor duram 90 dias. O assistente verifica-os no arranque e a cada 12 horas. Renova quando restam 30 dias ou se o nome ou endereço IP mudar e depois recarrega o Nginx. A CA de confiança permanece no volume `tls-data`. Guarda uma cópia protegida de todo o volume juntamente com os volumes da base de dados. Distribui aos clientes apenas `root.crt`.

Um estado inválido, incompleto ou de expiração iminente da CA impede o arranque. Para substituir a CA manualmente, para o serviço, guarda uma cópia cifrada do volume TLS, substitui esse volume por um vazio e arranca. Confirma e instala o novo certificado raiz em todos os clientes. Preserva o volume do espaço de trabalho. Só restaura um volume TLS anterior se a respetiva CA continuar válida.
