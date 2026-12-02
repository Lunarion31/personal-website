# Lumi flower cluster for Fastfetch

A static three-flower logo: 48 columns by 31 rows, with shorter stems and a leafy base.

Preview without changing your configuration:

```sh
fastfetch --logo-type file-raw --logo '/Users/toaster/personal portfolio/terminal-art/lumi-flowers.ansi'
```

`lumi-flowers.ansi` includes true-color ANSI escapes and Unicode shade blocks. `lumi-flowers.txt` is an uncolored, ASCII-only alternative. The colored file works best on a dark terminal background with true-color support.

To make it permanent, merge the `logo` object from `fastfetch-logo.jsonc` into your existing Fastfetch configuration. Do not replace the rest of your configuration. Update the source path if you move the file.

Fastfetch reference: https://github.com/fastfetch-cli/fastfetch/wiki/Logo-options
