import chalk from "chalk";

const timestamp = () => {
    const now = new Date();
    return `[${now.toLocaleTimeString("en-US", { hour12: false })}]`;
};

export const log = {
    info: (msg: string) => console.log(`${chalk.gray(timestamp())} ${chalk.white("INFO")} ${msg}`),
    success: (msg: string) => console.log(`${chalk.gray(timestamp())} ${chalk.green("✓")} ${msg}`),
    warning: (msg: string) => console.log(`${chalk.gray(timestamp())} ${chalk.yellow("⚠")} ${msg}`),
    error: (msg: string) => console.log(`${chalk.gray(timestamp())} ${chalk.red("✗")} ${msg}`),

    opportunity: (data: { market: string; yesPrice: number; noPrice: number; profit: number; profitPercent: number }) => {
        console.log("");
        console.log(chalk.bgYellow.black(` 💰 ARBITRAGE OPPORTUNITY! `));
        console.log(chalk.yellow(`   ${data.market.substring(0, 60)}...`));
        console.log(chalk.white(`   YES: $${data.yesPrice.toFixed(4)} | NO: $${data.noPrice.toFixed(4)}`));
        console.log(chalk.green(`   Profit: $${data.profit.toFixed(4)}/share (${data.profitPercent.toFixed(2)}%)`));
        console.log("");
    },

    divider: () => console.log(chalk.gray("─".repeat(60))),

    banner: (title: string) => {
        console.log("");
        console.log(chalk.cyan(`  ╔${"═".repeat(title.length + 4)}╗`));
        console.log(chalk.cyan(`  ║  ${title}  ║`));
        console.log(chalk.cyan(`  ╚${"═".repeat(title.length + 4)}╝`));
        console.log("");
    },
};
