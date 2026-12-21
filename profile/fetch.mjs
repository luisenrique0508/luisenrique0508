import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const CONFIG_PATH = path.join(ROOT, "profile", "config.json");
const DATA_DIR = path.join(ROOT, "profile", "data");
const OUTPUT_PATH = path.join(DATA_DIR, "github.json");

const config = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
const username = config.username;
const token = process.env.PROFILE_TOKEN?.trim() || process.env.GITHUB_TOKEN?.trim();

if (!token) {
  console.log(
    "No PROFILE_TOKEN or GITHUB_TOKEN found. Skipping GitHub GraphQL fetch (cards will render with sample data)."
  );
  process.exit(0);
}

const QUERY = `
  query ProfileData($login: String!) {
    user(login: $login) {
      followers {
        totalCount
      }
      pullRequests {
        totalCount
      }
      issues {
        totalCount
      }
      repositories(
        first: 100
        ownerAffiliations: OWNER
        isFork: false
        orderBy: { field: UPDATED_AT, direction: DESC }
      ) {
        totalCount
        nodes {
          name
          stargazerCount
          languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
            edges {
              size
              node {
                name
                color
              }
            }
          }
        }
      }
      contributionsCollection {
        totalCommitContributions
        restrictedContributionsCount
        contributionCalendar {
          totalContributions
          weeks {
            contributionDays {
              date
              contributionCount
            }
          }
        }
      }
    }
  }
`;

function computeStreaks(days) {
  let longest = 0;
  let longestStart = null;
  let longestEnd = null;
  let run = 0;
  let runStart = null;

  for (const day of days) {
    if (day.count > 0) {
      if (run === 0) runStart = day.date;
      run += 1;
      if (run >= longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = day.date;
      }
    } else {
      run = 0;
      runStart = null;
    }
  }

  let current = 0;
  let currentStart = null;
  let currentEnd = null;

  // Walk backwards from the latest day; allow today to be 0 if yesterday had activity
  let idx = days.length - 1;
  if (idx >= 0 && days[idx].count === 0 && idx > 0 && days[idx - 1].count > 0) {
    idx -= 1;
  }
  while (idx >= 0 && days[idx].count > 0) {
    if (current === 0) currentEnd = days[idx].date;
    currentStart = days[idx].date;
    current += 1;
    idx -= 1;
  }

  return {
    current: { length: current, start: currentStart, end: currentEnd },
    longest: { length: longest, start: longestStart, end: longestEnd },
  };
}

const response = await fetch("https://api.github.com/graphql", {
  method: "POST",
  headers: {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
    "User-Agent": `${username}-profile-cards`,
  },
  body: JSON.stringify({
    query: QUERY,
    variables: { login: username },
  }),
});

if (!response.ok) {
  console.error(`GitHub API HTTP error: ${response.status} ${response.statusText}`);
  process.exit(1);
}

const payload = await response.json();
if (payload.errors?.length) {
  console.error("GitHub GraphQL errors:", JSON.stringify(payload.errors, null, 2));
  process.exit(1);
}

const user = payload.data?.user;
if (!user) {
  console.error(`GitHub user "${username}" not found.`);
  process.exit(1);
}

const repos = user.repositories.nodes ?? [];
const stars = repos.reduce((sum, repo) => sum + (repo.stargazerCount ?? 0), 0);

const langMap = new Map();
for (const repo of repos) {
  for (const edge of repo.languages?.edges ?? []) {
    const name = edge.node.name;
    const prev = langMap.get(name) ?? { name, color: edge.node.color, size: 0 };
    prev.size += edge.size;
    langMap.set(name, prev);
  }
}

const totalLangBytes = [...langMap.values()].reduce((sum, l) => sum + l.size, 0);
const languages = [...langMap.values()]
  .sort((a, b) => b.size - a.size)
  .map((l) => ({
    name: l.name,
    color: l.color,
    size: l.size,
    percent: totalLangBytes > 0 ? (l.size / totalLangBytes) * 100 : 0,
  }));

const calendarWeeks = user.contributionsCollection.contributionCalendar.weeks ?? [];
const days = calendarWeeks.flatMap((w) =>
  w.contributionDays.map((d) => ({
    date: d.date,
    count: d.contributionCount,
  }))
);

const streaks = computeStreaks(days);

const output = {
  fetchedAt: new Date().toISOString(),
  username,
  stats: {
    commits:
      (user.contributionsCollection.totalCommitContributions ?? 0) +
      (user.contributionsCollection.restrictedContributionsCount ?? 0),
    prs: user.pullRequests?.totalCount ?? 0,
    issues: user.issues?.totalCount ?? 0,
    stars,
    repos: user.repositories?.totalCount ?? repos.length,
    followers: user.followers?.totalCount ?? 0,
  },
  languages,
  contributions: {
    total: user.contributionsCollection.contributionCalendar.totalContributions ?? 0,
    weeks: calendarWeeks.map((w) =>
      w.contributionDays.map((d) => ({
        date: d.date,
        count: d.contributionCount,
      }))
    ),
    currentStreak: streaks.current,
    longestStreak: streaks.longest,
  },
};

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.writeFileSync(OUTPUT_PATH, JSON.stringify(output, null, 2) + "\n", "utf8");
console.log(`Saved GitHub data for @${username} to ${path.relative(ROOT, OUTPUT_PATH)}`);
