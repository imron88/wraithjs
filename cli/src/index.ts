#!/usr/bin/env node
import { Command } from "commander";

const program = new Command();

program
  .name("wraithjs")
  .description("WraithJS CLI — Client-side attack surface and secret scanner")
  .version("2.0.0");

program
  .command("scan <target>")
  .description("Trigger a scan against an authorized target via the WraithJS REST API")
  .option("-m, --mode <mode>", "Scan mode: domain, deep, or smart", "domain")
  .action((target, options) => {
    console.log(`[WraithJS CLI] Scan target: ${target} (mode: ${options.mode})`);
    console.log(`[WraithJS CLI] Note: Full REST API integration will be enabled in Phase 10.`);
  });

program.parse(process.argv);
