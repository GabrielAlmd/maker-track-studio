# Maker Track Studio v1.2.0 release notes

## English

### A clearer workspace

- A consistent visual foundation improves navigation, spacing, icons, readable tables and numeric alignment across the application, in light and dark themes and both supported languages.
- Dashboards surface recorded operational information with clearer metrics, status and progress. They do not imply live printer telemetry.
- Production and commercial workflows reduce repeated input and navigation. Review allocations, reservations, dispatch and order financials in their existing workflows.
- Cost breakdowns make production estimates, measured costs, margin, markup and discounts easier to understand. Historical accepted commercial terms and actual fulfilment costs remain authoritative; incomplete cost evidence does not become zero.

### Guidance and recovery

- Optional first-run setup guides you through printers, calculation defaults, materials, models and a first print. Business Operations remains optional.
- Search the local Help Center and access contextual explanations and task guides in English and Portuguese (Portugal), including offline.
- Unsaved calculation defaults are protected when navigating away. Workspace restoration requires explicit confirmation before replacement.
- Dependency updates address known Vite and semver advisories and refresh Axios and related npm packages.

### Upgrade, backup and recovery

1. Before upgrading from v1.1.0, export a full ZIP in **Settings → Data & Backups** and retain the previous installer or complete portable directory. On Self-Hosted, stop services and retain copies of all persistent volumes, including TLS storage, and the previous image digest.
2. Close the application. Upgrade the installed Windows version in place, or extract the complete Windows portable ZIP or Linux archive into a fresh directory. Obtain packages and checksums from the [official releases](https://github.com/GabrielAlmd/maker-track-studio/releases).
3. Open the migrated workspace twice and compare existing printers, materials, production, commercial records, accepted terms, attachments and settings with their pre-upgrade state. Review inventory and financial balances.
4. If recovery is needed, preserve the upgraded data separately. Restore the pre-upgrade ZIP in a separate workspace using the previous compatible application, or restore the complete pre-upgrade volume set with the previous container digest. Transactions after the backup are not included. [SQLite recovery](SQLITE_RECOVERY.md) · [Self-Hosted recovery](SELF_HOSTED.md)

### Desktop updates and limitations

The Desktop update manager checks official GitHub releases according to the selected channel (Stable, RC, Beta or Alpha), downloads compatible packages and checks SHA-256. A verified Windows NSIS installer can be copied to Downloads by default or another chosen directory. Create and verify a recovery backup, close the application, and install manually. SHA-256 verifies package integrity against the published metadata, not an independent publisher identity. Automatic installer execution is not enabled, including for Stable; the proposed signed-manifest design is not implemented. Windows may display operating-system trust prompts; verify the source and checksum before proceeding. Offline use remains available. [Desktop installation and updates](../apps/desktop/README-DISTRIBUTION.md)

### Self-Hosted LAN

Use Self-Hosted only on a trusted LAN behind its authenticated HTTPS proxy, with a single owner of SQLite. Keep direct API access private and router port forwarding disabled. Upgrade with Compose using the exact published image digest for Linux AMD64 or ARM64. Transfer workspaces explicitly through backups. [LAN deployment](LAN_SECURITY.md) · [Self-Hosted guide](SELF_HOSTED.md)

## Português (Portugal)

### Um espaço de trabalho mais claro

- A base visual uniforme melhora a navegação, os espaçamentos, os ícones, a leitura das tabelas e o alinhamento de valores em toda a aplicação, nos temas claro e escuro e nos dois idiomas.
- Os painéis apresentam métricas, estados e progresso com base nos dados registados, sem simular telemetria de impressoras em tempo real.
- Os fluxos de produção e operações comerciais reduzem a repetição de dados e a navegação. Reveja as afetações, reservas, expedições e valores financeiros das encomendas nos fluxos existentes.
- Os detalhes de custos facilitam a compreensão das estimativas de produção, dos custos medidos, da margem, da majoração sobre o custo e dos descontos. Mantêm-se as condições comerciais aceites e os custos reais de expedição; a ausência de dados de custo não equivale a zero.

### Orientação e recuperação

- A configuração inicial opcional orienta a criação de impressoras, revisão dos valores de cálculo, materiais, modelos e primeira impressão. O módulo de Operações Comerciais continua opcional.
- O Centro de Ajuda local permite pesquisar explicações contextuais e guias de tarefas em inglês e português de Portugal, mesmo sem ligação à Internet.
- A navegação protege alterações não guardadas aos valores de cálculo. O restauro do espaço de trabalho exige confirmação explícita antes da substituição dos dados.
- As atualizações de dependências corrigem vulnerabilidades conhecidas do Vite e semver e atualizam Axios e pacotes npm relacionados.

### Atualização, cópia de segurança e recuperação

1. Antes de atualizar a partir da v1.1.0, exporte um ZIP completo em **Definições → Dados e cópias de segurança** e guarde o instalador anterior ou a pasta portátil completa. No servidor local, pare os serviços e guarde cópias de todos os volumes, incluindo o armazenamento TLS, e o identificador SHA-256 da imagem anterior.
2. Feche a aplicação. Atualize a versão instalada no Windows na mesma pasta ou extraia o ZIP portátil do Windows ou o arquivo Linux para uma pasta nova. Obtenha os pacotes e as somas de verificação nas [versões oficiais](https://github.com/GabrielAlmd/maker-track-studio/releases).
3. Abra o espaço de trabalho migrado duas vezes e confira as impressoras, os materiais, a produção, os registos comerciais, as condições aceites, os anexos e as definições. Reveja o inventário e os saldos financeiros.
4. Se precisar de recuperar, preserve os dados atualizados em separado. Restaure o ZIP anterior num espaço de trabalho distinto com a versão compatível ou restaure todos os volumes anteriores com o identificador SHA-256 da imagem anterior. A cópia não inclui transações posteriores à sua criação. [Recuperação SQLite](SQLITE_RECOVERY.md) · [Recuperação no servidor local](SELF_HOSTED.md)

### Atualizações Desktop

O gestor de atualizações Desktop consulta as versões oficiais do GitHub conforme o canal escolhido (Estável, RC, Beta ou Alfa), descarrega pacotes compatíveis e verifica o SHA-256. Pode guardar uma cópia do instalador NSIS verificado na pasta Transferências por defeito ou noutra localização escolhida. Crie e verifique uma cópia de recuperação, feche a aplicação e instale manualmente. A soma SHA-256 verifica a integridade face aos dados publicados, não a identidade independente do editor. A execução automática do instalador não está ativa, mesmo no canal Estável; o projeto de manifesto assinado ainda não está implementado. O Windows pode apresentar avisos de confiança do sistema operativo; confirme a origem e a soma de verificação antes de prosseguir. A utilização offline continua disponível. [Instalação e atualizações Desktop](../apps/desktop/README-DISTRIBUTION.md)

### Servidor em LAN

Utilize o servidor apenas numa LAN de confiança através do proxy HTTPS autenticado, com uma única instância responsável pela base de dados SQLite. Mantenha a API privada e o encaminhamento de portas do router desativado. Atualize com Compose e o identificador SHA-256 exato da imagem oficial para Linux AMD64 ou ARM64. Transfira espaços de trabalho explicitamente através de cópias de segurança. [Instalação em LAN](LAN_SECURITY.md) · [Guia do servidor local](SELF_HOSTED.md)
