import type { PluginServerContext } from "@getpaseo/plugin/server";
import { loadGitCommits, loadGitTree, searchGitCommits } from "./server/git";
import { gitTreeCommitsRpc, gitTreeRpc, gitTreeSearchRpc } from "./shared/git-tree";

export default function contribute(server: PluginServerContext) {
  server.handle(gitTreeRpc, loadGitTree);
  server.handle(gitTreeCommitsRpc, loadGitCommits);
  server.handle(gitTreeSearchRpc, searchGitCommits);
  return () => {};
}
