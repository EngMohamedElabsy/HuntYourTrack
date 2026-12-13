'use strict';
/**
 * The two addresses a project achievement can carry: the repository the code lives in, and the
 * post the student wrote about it.
 *
 * One implementation, because there are two backends and a student cannot be told two different
 * things about the same field depending on which one answered. Both routes require this module,
 * so "the MySQL route and the lite route refuse with the same sentence" is a property of the code
 * rather than a claim about two functions that happen to look alike.
 *
 * Each returns undefined when the caller said nothing about the field (a PATCH that does not
 * mention it), null when the student cleared it, and the stored spelling otherwise.
 */
const { ApiError } = require('./http');

const REPO_NOT_A_URL = 'A repository address has to be a full https://github.com/... address.';
const REPO_NOT_A_REPO = 'A repository address has to be a full https://github.com/owner/repository address.';
const POST_NOT_A_URL = 'A post address has to be a full https://www.linkedin.com/... address.';
const POST_NOT_A_POST = 'A LinkedIn address has to be a post, like https://www.linkedin.com/posts/... .';

const ADDRESS_MAX = 300;

/* A repository, and only a repository. A profile page, a gist, another host and github.com/owner
   on its own are refused: a published profile showing a "repository" that is really the student's
   profile is worse than showing no link at all. A .git suffix and a trailing slash are the same
   repository, so they are stored one way. */
function cleanRepoUrl(value) {
  if (value === undefined) return undefined;
  const raw = String(value || '').trim().slice(0, ADDRESS_MAX);
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch (err) { throw new ApiError(400, REPO_NOT_A_URL); }
  const parts = url.pathname.split('/').filter(Boolean);
  if (url.protocol !== 'https:' || !/^(www\.)?github\.com$/i.test(url.hostname) || parts.length < 2) {
    throw new ApiError(400, REPO_NOT_A_REPO);
  }
  return 'https://github.com/' + parts[0] + '/' + parts[1].replace(/\.git$/i, '');
}

/* A post. Profiles, feeds and share links are not posts, so they are refused rather than stored
   as though the student had written something. */
function cleanLinkedInUrl(value) {
  if (value === undefined) return undefined;
  const raw = String(value || '').trim().slice(0, ADDRESS_MAX);
  if (!raw) return null;
  let url;
  try { url = new URL(raw); } catch (err) { throw new ApiError(400, POST_NOT_A_URL); }
  const path = url.pathname.replace(/\/+$/, '');
  const isPost = /^\/(posts|pulse|feed\/update)\//i.test(path);
  if (url.protocol !== 'https:' || !/^(www\.)?linkedin\.com$/i.test(url.hostname) || !isPost) {
    throw new ApiError(400, POST_NOT_A_POST);
  }
  return 'https://www.linkedin.com' + path;
}

module.exports = {
  cleanRepoUrl,
  cleanLinkedInUrl,
  REPO_NOT_A_URL,
  REPO_NOT_A_REPO,
  POST_NOT_A_URL,
  POST_NOT_A_POST,
};
