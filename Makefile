.PHONY: install test build audit validate package-linux package-linux-arm64 pi-preflight gori-smoke clean

install:
	npm ci

test:
	npm test

build:
	npm run build

audit:
	npm audit --audit-level=high

validate:
	npm run validate:rules

package-linux:
	npm run package:linux

package-linux-arm64:
	npm run package:linux:arm64

pi-preflight:
	npm run raspberry-pi:preflight

gori-smoke:
	npm run gori:fixture-smoke -- $(FIXTURE)

clean:
	rm -rf out dist
