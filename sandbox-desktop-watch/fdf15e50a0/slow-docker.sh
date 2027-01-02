#!/bin/sh
case "$*" in *boot_id*) [ -f "$SLOW_FLAG" ] && sleep 7;; esac
exec /opt/docker-cli "$@"
