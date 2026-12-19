import type { PluginServerContext } from "@getpaseo/plugin/server";
import {
  loadGitCommits,
  loadGitReflog,
  loadGitRescue,
  loadGitTree,
  searchGitCommits,
} from "./server/git";
import {
  gitTreeCommitsRpc,
  gitTreeReflogRpc,
  gitTreeRescueRpc,
  gitTreeRpc,
  gitTreeSearchRpc,
} from "./shared/git-tree";

export default function contribute(server: PluginServerContext) {
  server.handle(gitTreeRpc, loadGitTree);
  server.handle(gitTreeCommitsRpc, loadGitCommits);
  server.handle(gitTreeSearchRpc, searchGitCommits);
  server.handle(gitTreeReflogRpc, loadGitReflog);
  server.handle(gitTreeRescueRpc, loadGitRescue);
  return () => {};
}
