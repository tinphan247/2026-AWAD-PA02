#include <cstdio>
#include <vector>
void mergeSort(std::vector<long long>& a, int l, int r) {
    if (r - l <= 1) return;
    int m = (l + r) / 2;
    mergeSort(a, l, m);
    mergeSort(a, m, r);
    std::vector<long long> tmp;
    tmp.reserve(r - l);
    int i = l, j = m;
    while (i < m && j < r) tmp.push_back(a[i] <= a[j] ? a[i++] : a[j++]);
    while (i < m) tmp.push_back(a[i++]);
    while (j < r) tmp.push_back(a[j++]);
    for (int k = 0; k < (int)tmp.size(); k++) a[l + k] = tmp[k];
}
int main() {
    int n; scanf("%d", &n);
    std::vector<long long> a(n);
    for (int i = 0; i < n; i++) scanf("%lld", &a[i]);
    mergeSort(a, 0, n);
    for (int i = 0; i < n; i++) printf("%lld%c", a[i], i + 1 < n ? ' ' : '\n');
    return 0;
}
