#!/bin/bash
# lab/sweep.sh <seeds> <players> <samples> variant...
s=$1; p=$2; k=$3; shift 3
printf '%s\n' "$@" | nice -n 19 xargs -P 3 -I{} sh -c "bun lab/measure.ts {} $s $p $k > lab/out/{}.log 2>&1"
for v in "$@"; do cat lab/out/$v.log; done
