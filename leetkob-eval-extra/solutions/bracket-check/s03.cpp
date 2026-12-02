#include <cstdio>
#include <cstdlib>

int main() {
    int n;
    if (scanf("%d", &n) != 1) return 0;
    int cap = 2, top = 0;
    char* buf = (char*)malloc(cap);
    bool ok = true;
    for (int i = 0; i < n; i++) {
        char ch;
        scanf(" %c", &ch);
        if (ch == '(' || ch == '[' || ch == '{') {
            if (top == cap) {
                cap *= 2;
                buf = (char*)realloc(buf, cap);
            }
            buf[top++] = ch;
        } else {
            char need = ch == ')' ? '(' : ch == ']' ? '[' : '{';
            if (top == 0 || buf[top - 1] != need) ok = false;
            else top--;
        }
    }
    free(buf);
    puts(ok && top == 0 ? "YES" : "NO");
    return 0;
}
