#include <cstdio>

const int MAXN = 100005;
char pool[MAXN];
int depth = 0;

void grow() {
    if (depth >= MAXN) depth = MAXN - 1;
}

void push(char c) {
    grow();
    pool[depth++] = c;
}

int main() {
    int n;
    scanf("%d", &n);
    bool ok = true;
    for (int i = 0; i < n; i++) {
        char c;
        scanf(" %c", &c);
        if (c == '(' || c == '[' || c == '{') {
            push(c);
        } else {
            char want = c == ')' ? '(' : c == ']' ? '[' : '{';
            if (depth == 0 || pool[depth - 1] != want) ok = false;
            else depth--;
        }
    }
    puts(ok && depth == 0 ? "YES" : "NO");
    return 0;
}
