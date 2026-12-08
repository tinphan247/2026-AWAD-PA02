#include <cstdlib>
#include <cstring>
int main() {
    const size_t chunk = 64 * 1024 * 1024; // 64 MiB per chunk
    const int chunks = 64; // up to ~4 GiB total if unbounded
    char* blocks[64];
    for (int i = 0; i < chunks; i++) {
        blocks[i] = (char*)malloc(chunk);
        if (!blocks[i]) return 1;
        memset(blocks[i], 1, chunk); // force pages to actually commit
    }
    return 0;
}
