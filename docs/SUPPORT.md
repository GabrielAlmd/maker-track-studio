# Backups, recovery and support

[Português](#português) · [English](#english)

## English

### Before updating or restoring

1. In **Settings > Data & Backups**, export a ZIP. Keep a copy off the device
   with the app version and date. Test it in a separate workspace.
2. Before updating, keep the previous package and close Desktop. For
   Self-Hosted, stop the service and save all volumes, including TLS storage.
   Follow the [container upgrade procedure](SELF_HOSTED.md#storage-and-lifecycle).
3. To restore, stop work in other browser sessions. Select the ZIP, choose
   **Import Backup** and check the filename. **Restore Backup** replaces the
   current workspace. After restoring, refresh other browser sessions and check
   the restored records.

To undo a restore, use the pre-restore ZIP or the recovery ZIP created during
replacement. To roll back an update, restore the pre-upgrade ZIP in a separate
workspace with the previous compatible version. The backup contains data up to
its export time. See [SQLite recovery](SQLITE_RECOVERY.md#restore-and-rollback)
for compatibility and the location of recovery copies.

If startup fails, preserve the data directory and journal files. Leave the lock
file in place and follow [storage recovery](SQLITE_RECOVERY.md#power-loss-or-disk-failure).

### Report a problem

Use the [bug report form](https://github.com/GabrielAlmd/maker-track-studio/issues/new?template=bug_report.yml).
Include the Desktop version shown in the sidebar (or the Self-Hosted image
tag/digest), OS and architecture, steps, expected/actual result and any displayed
failure code. If Desktop cannot open, identify the installer/archive version.

Desktop logs are stored at:

- Windows: `%LOCALAPPDATA%\3d-printing-cost-tracker\diagnostics\logs\application.log`.
- Linux: `${XDG_STATE_HOME:-~/.local/state}/3d-printing-cost-tracker/logs/application.log`.

Report a diagnostic failure code such as `DIAG_UNAVAILABLE` if shown. Review any
log excerpt before posting it. Never upload databases, backups, credentials,
private keys or personal data. Report vulnerabilities privately through the
[security policy](../SECURITY.md), not a public issue. For Self-Hosted, include
sanitized service logs and the deployment details requested in its guide.

Local logging is implemented. Automatic diagnostic-report export and next-start
diagnostic recovery remain planned; do not look for an export-report button.
See the [diagnostics guide](DIAGNOSTICS.md) for log rotation and details.

## Português

### Antes de atualizar ou recuperar

1. Exporte um ZIP em **Definições > Dados e cópias de segurança**. Guarde uma
   cópia fora do dispositivo, com a versão e a data. Teste-a numa área de
   trabalho separada.
2. Antes de atualizar, guarde o pacote anterior e feche a aplicação Desktop.
   Em Self-Hosted, pare o serviço e guarde todos os volumes, incluindo o
   armazenamento TLS. Consulte o [guia de atualização dos contentores](SELF_HOSTED.md#storage-and-lifecycle).
3. Para restaurar, interrompa o trabalho nos outros navegadores. Selecione o
   ZIP, escolha **Importar cópia** e confirme o nome do ficheiro.
   **Restaurar cópia** substitui a área de trabalho atual. Depois, atualize os
   outros navegadores e confira os registos restaurados.

Para desfazer um restauro, use o ZIP anterior ou a cópia de recuperação criada
durante a substituição. Para reverter uma atualização, restaure o ZIP anterior
numa área de trabalho separada com a versão compatível. A cópia contém os dados
até à data da exportação. Consulte [recuperação SQLite](SQLITE_RECOVERY.md#restore-and-rollback).

Se a aplicação não arrancar, preserve a pasta de dados e os ficheiros de diário.
Deixe o ficheiro de bloqueio no lugar e siga o
[procedimento de recuperação](SQLITE_RECOVERY.md#power-loss-or-disk-failure).

### Comunicar um problema

Use o [formulário de erro](https://github.com/GabrielAlmd/maker-track-studio/issues/new?template=bug_report.yml).
Inclua a versão Desktop indicada na barra lateral ou, para Self-Hosted, a
etiqueta e o identificador SHA-256 da imagem. Indique o sistema operativo, a
arquitetura, os passos, os resultados esperado e obtido e o código de falha
apresentado. Se a aplicação Desktop não abrir, indique a versão do instalador
ou do ficheiro compactado.

Os registos de diagnóstico Desktop ficam em:

- Windows: `%LOCALAPPDATA%\3d-printing-cost-tracker\diagnostics\logs\application.log`.
- Linux: `${XDG_STATE_HOME:-~/.local/state}/3d-printing-cost-tracker/logs/application.log`.

Se aparecer, comunique o código de diagnóstico, por exemplo `DIAG_UNAVAILABLE`.
Reveja os excertos antes de os publicar. Nunca envie bases de dados, cópias
de segurança, credenciais, chaves privadas ou dados pessoais. Comunique
vulnerabilidades em privado conforme a [política de segurança](../SECURITY.md).
Em Self-Hosted, inclua os registos de diagnóstico revistos e os detalhes de
instalação pedidos no respetivo guia.

A aplicação guarda registos de diagnóstico locais. A exportação de relatórios
e a recuperação de diagnóstico no arranque seguinte continuam planeadas.
Consulte [diagnósticos (em inglês)](DIAGNOSTICS.md).


## Desktop upgrade recovery / Recuperação da atualização

Follow the Desktop instructions for
[software updates](../apps/desktop/README-DISTRIBUTION.md#software-updates) or
[atualizações de software](../apps/desktop/README-DISTRIBUTION.md#atualizações-de-software).
