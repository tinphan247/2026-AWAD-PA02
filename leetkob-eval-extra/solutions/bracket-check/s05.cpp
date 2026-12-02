#include <cstdio>
#include <cstring>

char* st = nullptr;
int len = 0, cap = 0;

void push(char c) {
    if (len == cap) {
        int ncap = cap == 0 ? 8 : cap * 2;
        char* next = new char[ncap];
        if (len > 0) memcpy(next, st, len);
        if (cap >= (1 << 20)) delete[] st;
        st = next;
        cap = ncap;
    }
    st[len++] = c;
}

int main() {
    int n;
    scanf("%d", &n);
    bool ok = true;
    for (int i = 0; i < n; i++) {
        char c;
        scanf(" %c", &c);
        if (c == '(' || c == '[' || c == '{') push(c);
        else {
            char want = c == ')' ? '(' : c == ']' ? '[' : '{';
            if (len == 0 || st[len - 1] != want) ok = false;
            else len--;
        }
    }
    puts(ok && len == 0 ? "YES" : "NO");
    return 0;
}
