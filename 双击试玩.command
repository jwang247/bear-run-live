#!/bin/bash
cd "$(dirname "$0")" || exit 1
exec /bin/bash tools/manage-mac.sh preview
