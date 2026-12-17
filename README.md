# Agent platform guidance starter

Help colleagues choose where to build an agent, then check that choice against your company's rules. This is a standalone Microsoft 365 plugin. It combines an Azure-hosted MCP App with editable Agent Skills. It doesn't require a declarative agent or an SPFx project.

The widget starts with **Who will use the agent, and where?** It gives a starting recommendation and a check to make before you build. **Check company policy in Copilot** hands the assessment back to the conversation, where Copilot can apply the policy skills. If the host doesn't support that button, **Show review prompt** gives you the same request to copy into chat.

The assessment uses a smaller set of rules than Microsoft's [interactive wizard](https://microsoft.github.io/m365-copilot-studio-what-to-build-where/), based on the [platform guidance on Microsoft Learn](https://learn.microsoft.com/en-us/agents/agentic-choice/). External audiences, custom channels, and custom runtimes need a separate review. The result is a starting point, not an approval.

## Run locally

With Node.js 22 or later:

```shell
npm ci
npm test
npm start
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The preview runs the same widget as Copilot. It doesn't load company skills; use **Show review prompt** to see what the widget sends back to the conversation. The MCP endpoint is `/mcp` and the container health endpoint is `/healthz`.

## Add your own policies

1. For a small policy set, edit [`policy-register.md`](appPackage/skills/company-policy/references/policy-register.md). Replace the fictional example with approved rules. Include each rule's scope, ID, section, owner, effective date, and approved source.
2. For a separate area, copy the [`company-policy`](appPackage/skills/company-policy/) folder to `appPackage/skills/<your-policy-name>/`. Change the `name` to match the folder and write a `description` that says when Copilot should use it. Point the new `SKILL.md` to its own files in `references/`. The package script picks up any new skill folder automatically.
3. Bump `version` in [`appPackage/manifest.json`](appPackage/manifest.json), rebuild the ZIP with the same app ID, and publish the update. You don't need to redeploy Azure to change skills.

Only package content that everyone assigned the plugin may access. Use approved, permissioned links for more restricted sources. The public widget and MCP server accept fixed assessment choices only. The MCP server doesn't load policy files. The policy review happens in Copilot, so company policy content stays out of the Azure build context and tool calls.

For a smoke test, add a fictional **approved** rule to a test copy of the package (for example: `TEST-07 §3`: a customer-facing agent needs a privacy review), then check an external-audience assessment. Expect Copilot to identify `TEST-07 §3` under **Company requirements**, separately from the public recommendation. With the unmodified package, expect it to say that no approved policy is available. Remove the test rule before distributing the package.

## Host the widget on Azure

This example uses [Azure Container Apps](https://learn.microsoft.com/en-us/azure/container-apps/quickstart-code-to-cloud) and the included Dockerfile. For a demo, the endpoint can be anonymous because it exposes only public guidance and predefined choices. Use this mode in a test deployment only. Before inviting production users, secure the MCP endpoint with [OAuth](https://learn.microsoft.com/en-us/plugins/configure-plugin-mcp-servers#use-oauth-authentication), enforce it at the server or gateway, and configure the corresponding vault reference in the app manifest. Changing the manifest alone doesn't secure the endpoint.

Run from the repository root with the Azure CLI signed in to your intended subscription:

```shell
az containerapp up --name agent-platform-guide --resource-group rg-agent-platform-guide --location swedencentral --source . --ingress external --target-port 8080
az containerapp show --name agent-platform-guide --resource-group rg-agent-platform-guide --query properties.configuration.ingress.fqdn -o tsv
```

Visit `https://<fqdn>/` to check the widget and `https://<fqdn>/healthz` for the health check. Use `https://<fqdn>/mcp` for packaging. Normal Copilot calls are proxied by the host. If an approved host sends an `Origin` header, add the exact trusted origin to the server's `MCP_ALLOWED_ORIGINS` environment variable. Use a comma-separated list for multiple origins.

## Package and try in Copilot

Set the publisher name, privacy URL, and terms URL in [`appPackage/manifest.json`](appPackage/manifest.json) before tenant publication. Create a GUID once (for example, PowerShell `New-Guid`) and keep it for later updates:

```shell
npm run package:plugin -- --mcp-url https://<fqdn>/mcp --app-id <your-guid>
```

The output is `dist/agent-platform-guide.zip`. It includes the manifest, icons, and skills. It doesn't include the server or build files. Validate the ZIP with [Microsoft's app package validator](https://dev.teams.microsoft.com/tools/store-validation). Upload it in the Microsoft 365 admin center under **Agents > Tools > Registry**, or use your tenant's approved test upload route. See [Publish or share your plugin](https://learn.microsoft.com/en-us/microsoft-365/copilot/extensibility/publish).

Use **web Copilot Cowork** for the first end-to-end test. Enable the plugin, then ask, `Open the agent platform assessment.` Complete it and select **Check company policy in Copilot**. Confirm that the reply separates Microsoft guidance from policy findings and doesn't open another widget. The same package can be assigned to supported Copilot experiences; verify skill invocation and widget rendering separately in Copilot Chat before announcing Chat support. See [Cowork's MCP Apps support](https://learn.microsoft.com/en-us/copilot/cowork/mcp-apps-support).

## Change the assessment

Edit [`src/guidance.mjs`](src/guidance.mjs) to change questions and public recommendation rules. Both the widget and the MCP tool use this file. Keep internal policy decisions in your skills. After a widget change, update its `ui://` version in [`src/server.mjs`](src/server.mjs) so clients can fetch the new asset.
