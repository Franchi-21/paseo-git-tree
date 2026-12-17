import type { PluginClientContext } from "@getpaseo/plugin/client";
import { GitTreePanel } from "./client/git-tree-panel";
import { messages } from "./client/i18n";

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({
    id: "git-tree",
    title: messages.message("panelTitle"),
    icon: "GitBranch",
    locations: ["workspace", "explorer"],
    Component: GitTreePanel,
  });
  client.addCommandCenterItem({
    id: "open-git-tree",
    title: messages.message("openGitTree"),
    icon: "GitBranch",
    context: "workspace",
    onSelect({ workspaceLayout }) {
      workspaceLayout.open({ panelId: "git-tree" });
    },
  });
  return () => {};
}
