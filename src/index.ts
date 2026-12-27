#!/usr/bin/env node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import chalk from "chalk";
import { Command, Option } from "commander";
import inquirer from "inquirer";
import ora from "ora";
import { isSupportedNodeVersion, NODE_ENGINES_RANGE } from "./node-version.js";
import { isValidWorkerName, TEMPLATES, type Template, writeTemplate } from "./template.js";

function getClaudeConfigDir(): string {
  switch (os.platform()) {
    case "darwin":
      return path.join(os.homedir(), "Library", "Application Support", "Claude");
    case "win32":
      if (!process.env.APPDATA) {
        throw new Error("APPDATA environment variable is not set");
      }
      return path.join(process.env.APPDATA, "Claude");
    default:
      throw new Error(`Unsupported operating system for Claude configuration: ${os.platform()}`);
  }
}

async function updateClaudeConfig(name: string, directory: string) {
  try {
    const configFile = path.join(getClaudeConfigDir(), "claude_desktop_config.json");

    let config: {
      mcpServers?: Record<string, unknown>;
      [key: string]: unknown;
    };
    try {
      config = JSON.parse(await fs.readFile(configFile, "utf-8"));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        throw err;
      }

      // File doesn't exist, create initial config
      config = {};
      await fs.mkdir(path.dirname(configFile), { recursive: true });
    }

    if (!config.mcpServers) {
      config.mcpServers = {};
    }

    if (config.mcpServers[name]) {
      const { replace } = await inquirer.prompt([
        {
          type: "confirm",
          name: "replace",
          message: `An MCP server named "${name}" is already configured for Claude.app. Do you want to replace it?`,
          default: false,
        },
      ]);
      if (!replace) {
        console.log(
          chalk.yellow(`Skipped replacing Claude.app config for existing MCP server "${name}"`),
        );
        return;
      }
    }
    config.mcpServers[name] = {
      command: "node",
      args: [path.resolve(directory, "build", "index.js")],
    };

    await fs.writeFile(configFile, JSON.stringify(config, null, 2));
    console.log(chalk.green("✓ Successfully added MCP server to Claude.app configuration"));
  } catch {
    console.log(chalk.yellow("Note: Could not update Claude.app configuration"));
  }
}

async function createServer(
  directory: string,
  options: { name?: string; description?: string; template: Template },
) {
  // Check if directory already exists
  try {
    await fs.access(directory);
    console.log(chalk.red(`Error: Directory '${directory}' already exists.`));
    process.exit(1);
  } catch {
    // Directory doesn't exist, we can proceed
  }

  // In CI environments, skip interactive prompts and use defaults
  const isCI = process.env.CI === "true" || process.env.CI === "1";
  const isWorkers = options.template === "cloudflare-workers";

  const questions = [
    {
      type: "input",
      name: "name",
      message: "What is the name of your MCP server?",
      default: path.basename(directory),
      when: !options.name && !isCI,
    },
    {
      type: "input",
      name: "description",
      message: "What is the description of your server?",
      default: "A Model Context Protocol server",
      when: !options.description && !isCI,
    },
    {
      type: "confirm",
      name: "installForClaude",
      message: "Would you like to install this server for Claude.app?",
      default: true,
      when: !isCI && !isWorkers && (os.platform() === "darwin" || os.platform() === "win32"),
    },
    {
      type: "confirm",
      name: "runNpmInstall",
      message: "Would you like to run 'npm install'?",
      default: true,
      when: !isCI,
    },
    {
      type: "confirm",
      name: "initGit",
      message: "Would you like to initialize a git repository?",
      default: true,
      when: !isCI,
    },
  ];

  const answers = await inquirer.prompt(questions);

  // In CI, use defaults for any questions that were skipped
  if (isCI) {
    if (!answers.name) {
      answers.name = path.basename(directory);
    }
    if (!answers.description) {
      answers.description = "A Model Context Protocol server";
    }
    answers.runNpmInstall = true;
    answers.initGit = true;
    answers.installForClaude = false; // Don't try to install for Claude in CI
  }

  const config = {
    name: options.name || answers.name,
    description: options.description || answers.description,
  };

  if (isWorkers && !isValidWorkerName(config.name)) {
    console.log(
      chalk.red(
        `Error: '${config.name}' cannot be used as a Worker name. Use up to 63 lowercase letters, digits and hyphens, and do not start or end with a hyphen.`,
      ),
    );
    process.exit(1);
  }

  const spinner = ora("Creating MCP server...").start();

  try {
    // Create project directory
    await fs.mkdir(directory);

    // Copy template files
    await writeTemplate(options.template, directory, config);

    spinner.succeed(chalk.green("MCP server created successfully!"));

    if (answers.installForClaude) {
      await updateClaudeConfig(config.name, directory);
    }

    // Run npm install if requested
    if (answers.runNpmInstall) {
      spinner.start("Running npm install...");
      try {
        const { exec } = await import("node:child_process");
        await new Promise<void>((resolve, reject) => {
          exec("npm install", { cwd: directory }, (error) => {
            if (error) reject(error);
            else resolve();
          });
        });
        spinner.succeed(chalk.green("npm install completed successfully!"));
      } catch (error) {
        spinner.fail(chalk.red("Failed to run npm install"));
        console.error(error);
      }
    }

    // Initialize git repository if requested
    if (answers.initGit) {
      spinner.start("Initializing git repository...");
      try {
        const { exec } = await import("node:child_process");

        // Initialize git repository
        try {
          await new Promise<void>((resolve, reject) => {
            exec("git init", { cwd: directory }, (error) => {
              if (error) reject(error);
              else resolve();
            });
          });
        } catch (error) {
          throw new Error(`Failed to initialize git repository: ${error}`);
        }

        // Add all files to git
        try {
          await new Promise<void>((resolve, reject) => {
            exec("git add .", { cwd: directory }, (error) => {
              if (error) reject(error);
              else resolve();
            });
          });
        } catch (error) {
          throw new Error(`Failed to stage files (git add): ${error}`);
        }

        // Create initial commit
        try {
          await new Promise<void>((resolve, reject) => {
            exec('git commit -m "initialize"', { cwd: directory }, (error) => {
              if (error) reject(error);
              else resolve();
            });
          });
        } catch (error) {
          throw new Error(`Failed to create initial commit: ${error}`);
        }

        spinner.succeed(chalk.green("Git repository initialized successfully!"));
      } catch (error) {
        spinner.fail(
          chalk.red(error instanceof Error ? error.message : "Failed to initialize git repository"),
        );
        console.error(error);
      }
    }

    // Print next steps
    console.log("\nNext steps:");
    console.log(chalk.cyan(`  cd ${directory}`));
    console.log(chalk.cyan("  npm install"));
    if (isWorkers) {
      console.log(chalk.cyan(`  npm run dev     ${chalk.reset("# http://localhost:8787/mcp")}`));
      console.log(chalk.cyan("  npm run deploy\n"));
      return;
    }
    console.log(chalk.cyan(`  npm run build  ${chalk.reset("# or: npm run watch")}`));
    console.log(
      chalk.cyan(`  npm link       ${chalk.reset("# optional, to make available globally")}\n`),
    );
  } catch (error) {
    spinner.fail(chalk.red("Failed to create MCP server"));
    console.error(error);
    process.exit(1);
  }
}

const HELP_TEXT_AFTER = `
Templates:
  stdio               Local server that a client starts as a process (default)
  cloudflare-workers  Remote server on Cloudflare Workers, served at /mcp.
                      It has no authentication: once deployed, anyone who
                      knows the URL can call its tools.

Interactive prompts (skipped when CI=true or CI=1):
  - Server name, only when --name is not given (default: basename of <directory>)
  - Description, only when --description is not given
    (default: "A Model Context Protocol server")
  - Install for Claude.app, stdio template on macOS and Windows only: adds
    { "command": "node", "args": ["<absolute path>/build/index.js"] } under
    "mcpServers.<name>" in claude_desktop_config.json, asking before replacing
    an existing entry with the same name
  - Run "npm install" in the new directory
  - Initialize a git repository (git init, git add ., git commit -m "initialize")

When CI=true or CI=1:
  No prompts. Missing name/description fall back to the defaults above,
  "npm install" and git initialization always run, and Claude.app config is
  never touched.

Notes:
  - The server name is used as the package.json "name" and "bin" key, the
    McpServer name in src/index.ts, and the Claude.app config key.
  - With the cloudflare-workers template, the server name is also the Worker
    name: up to 63 lowercase letters, digits and hyphens.
  - The cloudflare-workers template needs Node.js 22.19 or later,
    because Wrangler does.
  - Exits with code 1 if <directory> already exists or the files cannot be
    created. Failures of "npm install", git initialization or the Claude.app
    config update are reported but do not change the exit code.
  - Requires Node.js ${NODE_ENGINES_RANGE}.

Examples:
  $ npx create-mcp-tools my-server
  $ npx create-mcp-tools my-server --name my-server --description "My MCP server"
  $ npx create-mcp-tools my-server --template cloudflare-workers
  $ npm create mcp-tools@latest my-server -- --name my-server

  With "npm create" / "npm init", put options after "--"; otherwise npm does
  not forward them to this command.
`;

if (!isSupportedNodeVersion(process.versions.node)) {
  console.error(
    chalk.red(
      `Error: create-mcp-tools requires Node.js ${NODE_ENGINES_RANGE} (current: ${process.version}).`,
    ),
  );
  process.exit(1);
}

const program = new Command()
  .name("create-mcp-tools")
  .description("Scaffold a new TypeScript MCP (Model Context Protocol) server project")
  .argument("<directory>", "directory to create (must not exist yet)")
  .option(
    "-n, --name <name>",
    "server name (default: basename of <directory>; skips the name prompt)",
  )
  .option(
    "-d, --description <description>",
    'server description (default: "A Model Context Protocol server"; skips the description prompt)',
  )
  .addOption(
    new Option("-t, --template <template>", "project template").choices(TEMPLATES).default("stdio"),
  )
  .addHelpText("after", HELP_TEXT_AFTER)
  .action(createServer);

program.parse();
