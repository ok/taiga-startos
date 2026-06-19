# taigaio publishes amd64-only images, so this package is x86_64-only.
ARCHES := x86
# overrides to s9pk.mk must precede the include statement
include s9pk.mk
